package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strings"
)

// The dev Postgres container. Run directly through docker or podman rather
// than compose, so it works without a compose provider installed.
const (
	containerName = "juggle-postgres"
	volumeName    = "juggle-postgres-data"
	image         = "docker.io/library/postgres:17-alpine"
	pgUser        = "juggle"
	pgPassword    = "juggle"
	devDB         = "juggle"
	testDB        = "juggle_test"
)

type container struct {
	engine string
	port   string
}

// newContainer picks the container engine: --engine/CONTAINER_ENGINE when
// set, otherwise whichever of docker and podman is on PATH.
func newContainer(engine, port string) (*container, error) {
	if engine == "" {
		engine = os.Getenv("CONTAINER_ENGINE")
	}
	if engine == "" {
		engine = detectEngine(port)
	}
	if engine == "" {
		return nil, errors.New("neither docker nor podman found on PATH")
	}
	return &container{engine: engine, port: port}, nil
}

// detectEngine picks among the installed engines: the one already running
// the container, else the one that has it, else the first. Using the other
// one would make a second container that fights over the port.
func detectEngine(port string) string {
	var installed []*container
	for _, engine := range []string{"docker", "podman"} {
		if _, err := exec.LookPath(engine); err == nil {
			installed = append(installed, &container{engine: engine, port: port})
		}
	}
	for _, all := range []bool{false, true} {
		for _, c := range installed {
			if found, err := c.find(all); err == nil && found {
				return c.engine
			}
		}
	}
	if len(installed) == 0 {
		return ""
	}
	return installed[0].engine
}

// output runs the engine with args and returns its trimmed stdout.
func (c *container) output(args ...string) (string, error) {
	out, err := exec.Command(c.engine, args...).Output()
	if exitErr, ok := errors.AsType[*exec.ExitError](err); ok {
		return "", fmt.Errorf("%s %s: %w: %s", c.engine, strings.Join(args, " "), err, exitErr.Stderr)
	}
	if err != nil {
		return "", fmt.Errorf("%s %s: %w", c.engine, strings.Join(args, " "), err)
	}
	return strings.TrimSpace(string(out)), nil
}

// run runs the engine with args attached to the terminal.
func (c *container) run(args ...string) error {
	cmd := exec.Command(c.engine, args...)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("%s %s: %w", c.engine, strings.Join(args, " "), err)
	}
	return nil
}

func (c *container) find(all bool) (bool, error) {
	args := []string{"ps", "-q", "--filter", "name=^" + containerName + "$"}
	if all {
		args = append(args, "-a")
	}
	id, err := c.output(args...)
	return id != "", err
}

// start creates the container on first use and starts it if stopped.
func (c *container) start() error {
	running, err := c.find(false)
	if err != nil || running {
		return err
	}
	exists, err := c.find(true)
	if err != nil {
		return err
	}
	if exists {
		_, err = c.output("start", containerName)
		return err
	}
	_, err = c.output("run", "-d", "--name", containerName,
		"-e", "POSTGRES_USER="+pgUser,
		"-e", "POSTGRES_PASSWORD="+pgPassword,
		"-e", "POSTGRES_DB="+devDB,
		"-p", c.port+":5432",
		"-v", volumeName+":/var/lib/postgresql/data",
		image)
	return err
}

func (c *container) stop() error {
	exists, err := c.find(true)
	if err != nil || !exists {
		return err
	}
	_, err = c.output("stop", containerName)
	return err
}

func (c *container) destroy() error {
	if _, err := c.output("rm", "-f", containerName); err != nil {
		return err
	}
	_, err := c.output("volume", "rm", "-f", volumeName)
	return err
}

func (c *container) psql(database string) error {
	return c.run("exec", "-it", containerName, "psql", "-U", pgUser, "-d", database)
}
