package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/rivo/uniseg"
)

// ProjectService wraps projects: named collections of a user's goals,
// complete once every goal is achieved. Only the owner can change a
// project, and only their own goals can go in it. A private project is
// the owner's alone; a shared one can be read by anyone with its id.
type ProjectService struct {
	q     *dbgen.Queries
	db    TxBeginner
	goals *GoalService
}

// NewProjectService constructs a ProjectService. db makes creating a
// project with its goals atomic.
func NewProjectService(q *dbgen.Queries, db TxBeginner) *ProjectService {
	return &ProjectService{q: q, db: db, goals: NewGoalService(q)}
}

// ProjectView is a project with its goals (and their progress), in the
// order they were added.
type ProjectView struct {
	dbgen.Project
	Goals      []GoalView
	Completion ProjectCompletion
}

// Create adds a project owned by owner holding goalIDs, which must all be
// owner's. A project may start out empty and get its goals later.
func (s *ProjectService) Create(
	ctx context.Context, owner, id pgtype.UUID, name string, description *string, goalIDs []pgtype.UUID,
) (dbgen.Project, error) {
	for _, goalID := range goalIDs {
		if _, err := s.goals.getOwned(ctx, owner, goalID); err != nil {
			return dbgen.Project{}, err
		}
	}
	var project dbgen.Project
	err := inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		now := requiredTimestamptz(time.Now())
		var err error
		project, err = q.CreateProject(ctx, dbgen.CreateProjectParams{
			ID:          id,
			UserID:      owner,
			Name:        name,
			Description: nonEmptyText(description),
			CreatedAt:   now,
			CreatedBy:   owner,
		})
		if err != nil {
			return fmt.Errorf("project: create: %w", err)
		}
		for _, goalID := range goalIDs {
			if err := q.AddProjectGoal(ctx, dbgen.AddProjectGoalParams{ProjectID: id, GoalID: goalID, CreatedAt: now}); err != nil {
				return fmt.Errorf("project: add goal: %w", err)
			}
		}
		return nil
	})
	if err != nil {
		return dbgen.Project{}, err
	}
	return project, nil
}

// List returns owner's projects, newest first, with their goals' progress.
func (s *ProjectService) List(ctx context.Context, owner pgtype.UUID) ([]ProjectView, error) {
	projects, err := s.q.ListProjectsByUser(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("project: list: %w", err)
	}
	return s.views(ctx, owner, projects)
}

// Get returns one of owner's projects with its goals' progress.
func (s *ProjectService) Get(ctx context.Context, owner, id pgtype.UUID) (ProjectView, error) {
	project, err := s.getOwned(ctx, owner, id)
	if err != nil {
		return ProjectView{}, err
	}
	views, err := s.views(ctx, owner, []dbgen.Project{project})
	if err != nil {
		return ProjectView{}, err
	}
	return views[0], nil
}

// GetReadable returns a project viewer may read: one of their own, or a
// shared one of someone else's, with its goals' progress from its
// owner's logs. Anything else, a private project of someone else's
// included, is ErrNotFound. viewer may be the zero UUID (no account).
func (s *ProjectService) GetReadable(ctx context.Context, viewer, id pgtype.UUID) (ProjectView, error) {
	project, err := s.q.GetProject(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ProjectView{}, ErrNotFound
		}
		return ProjectView{}, fmt.Errorf("project: get: %w", err)
	}
	if project.UserID != viewer && project.Visibility != dbgen.ProjectVisibilityShared {
		return ProjectView{}, ErrNotFound
	}
	views, err := s.views(ctx, project.UserID, []dbgen.Project{project})
	if err != nil {
		return ProjectView{}, err
	}
	return views[0], nil
}

// views attaches goals and completion to projects, reading every goal's
// progress once even when goals are shared between projects.
func (s *ProjectService) views(ctx context.Context, owner pgtype.UUID, projects []dbgen.Project) ([]ProjectView, error) {
	members, err := s.q.ListProjectGoalsByUser(ctx, owner)
	if err != nil {
		return nil, fmt.Errorf("project: goals: %w", err)
	}
	goals, err := s.goals.ListByUser(ctx, owner)
	if err != nil {
		return nil, err
	}
	withProgress, err := s.goals.WithProgress(ctx, owner, goals)
	if err != nil {
		return nil, err
	}
	byID := make(map[pgtype.UUID]GoalView, len(withProgress))
	for _, g := range withProgress {
		byID[g.ID] = g
	}
	byProject := map[pgtype.UUID][]GoalView{}
	for _, m := range members {
		if g, ok := byID[m.GoalID]; ok {
			byProject[m.ProjectID] = append(byProject[m.ProjectID], g)
		}
	}
	views := make([]ProjectView, len(projects))
	for i, p := range projects {
		g := byProject[p.ID]
		views[i] = ProjectView{Project: p, Goals: g, Completion: projectCompletion(g)}
	}
	return views, nil
}

// ProjectPatch is an edit to a project: nil leaves a field as it is, and
// an empty description clears it.
type ProjectPatch struct {
	Name        *string
	Description *string
	Visibility  *dbgen.ProjectVisibility
	// Icon is a single grapheme (an emoji, say); "" clears it.
	Icon *string
}

// ErrInvalidIcon is returned for a project icon that isn't exactly one
// grapheme (one emoji or character, however many code points it takes).
var ErrInvalidIcon = errors.New("a project icon is a single character or emoji")

// checkIcon validates a project icon: one grapheme cluster, not
// whitespace, at most 32 bytes.
func checkIcon(icon string) error {
	if len(icon) > 32 || uniseg.GraphemeClusterCount(icon) != 1 || strings.TrimSpace(icon) == "" {
		return ErrInvalidIcon
	}
	return nil
}

// Update edits a project's name, description, or visibility.
func (s *ProjectService) Update(ctx context.Context, owner, id pgtype.UUID, patch ProjectPatch) (dbgen.Project, error) {
	project, err := s.getOwned(ctx, owner, id)
	if err != nil {
		return dbgen.Project{}, err
	}
	params := dbgen.UpdateProjectParams{
		ID:          id,
		Name:        project.Name,
		Description: project.Description,
		Visibility:  project.Visibility,
		Icon:        project.Icon,
		UpdatedAt:   requiredTimestamptz(time.Now()),
		UpdatedBy:   owner,
	}
	if patch.Name != nil {
		params.Name = *patch.Name
	}
	if patch.Description != nil {
		params.Description = nonEmptyText(patch.Description)
	}
	if patch.Visibility != nil {
		params.Visibility = *patch.Visibility
	}
	if patch.Icon != nil {
		if *patch.Icon != "" {
			if err := checkIcon(*patch.Icon); err != nil {
				return dbgen.Project{}, err
			}
		}
		params.Icon = nonEmptyText(patch.Icon)
	}
	updated, err := s.q.UpdateProject(ctx, params)
	if err != nil {
		return dbgen.Project{}, fmt.Errorf("project: update: %w", err)
	}
	return updated, nil
}

// Delete soft-deletes a project. Its goals stay.
func (s *ProjectService) Delete(ctx context.Context, owner, id pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, id); err != nil {
		return err
	}
	if err := s.q.SoftDeleteProject(ctx, dbgen.SoftDeleteProjectParams{
		ID:        id,
		DeletedAt: requiredTimestamptz(time.Now()),
		DeletedBy: owner,
	}); err != nil {
		return fmt.Errorf("project: delete: %w", err)
	}
	return nil
}

// AddGoal puts one of owner's goals in one of their projects; adding it
// twice is a no-op.
func (s *ProjectService) AddGoal(ctx context.Context, owner, projectID, goalID pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, projectID); err != nil {
		return err
	}
	if _, err := s.goals.getOwned(ctx, owner, goalID); err != nil {
		return err
	}
	if err := s.q.AddProjectGoal(ctx, dbgen.AddProjectGoalParams{
		ProjectID: projectID, GoalID: goalID, CreatedAt: requiredTimestamptz(time.Now()),
	}); err != nil {
		return fmt.Errorf("project: add goal: %w", err)
	}
	return nil
}

// RemoveGoal takes a goal out of a project; the goal itself stays. A goal
// that isn't in the project is a no-op.
func (s *ProjectService) RemoveGoal(ctx context.Context, owner, projectID, goalID pgtype.UUID) error {
	if _, err := s.getOwned(ctx, owner, projectID); err != nil {
		return err
	}
	if err := s.q.RemoveProjectGoal(ctx, dbgen.RemoveProjectGoalParams{ProjectID: projectID, GoalID: goalID}); err != nil {
		return fmt.Errorf("project: remove goal: %w", err)
	}
	return nil
}

func (s *ProjectService) getOwned(ctx context.Context, owner, id pgtype.UUID) (dbgen.Project, error) {
	project, err := s.q.GetProject(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return dbgen.Project{}, ErrNotFound
		}
		return dbgen.Project{}, fmt.Errorf("project: get: %w", err)
	}
	// Projects are private: someone else's reads as missing.
	if project.UserID != owner {
		return dbgen.Project{}, ErrNotFound
	}
	return project, nil
}
