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
		for _, candidate := range []string{"docker", "podman"} {
			if _, err := exec.LookPath(candidate); err == nil {
				engine = candidate
				break
			}
		}
	}
	if engine == "" {
		return nil, errors.New("neither docker nor podman found on PATH")
	}
	return &container{engine: engine, port: port}, nil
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
