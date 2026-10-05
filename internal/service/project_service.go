package service

import (
	"context"
	"errors"
	"fmt"
	"time"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

var (
	// ErrProjectNeedsGoal is returned for a project without goals: one is
	// created with at least one, and its last goal can't be removed.
	ErrProjectNeedsGoal = errors.New("a project needs at least one goal")
)

// ProjectService wraps projects: named collections of a user's goals,
// complete once every goal is achieved. Only the owner can see or change
// a project, and only their own goals can go in it.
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
// owner's.
func (s *ProjectService) Create(
	ctx context.Context, owner, id pgtype.UUID, name string, description *string, goalIDs []pgtype.UUID,
) (dbgen.Project, error) {
	if len(goalIDs) == 0 {
		return dbgen.Project{}, ErrProjectNeedsGoal
	}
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

// Update renames a project or edits its description; nil leaves a field
// as it is and an empty description clears it.
func (s *ProjectService) Update(ctx context.Context, owner, id pgtype.UUID, name, description *string) (dbgen.Project, error) {
	project, err := s.getOwned(ctx, owner, id)
	if err != nil {
		return dbgen.Project{}, err
	}
	params := dbgen.UpdateProjectParams{
		ID:          id,
		Name:        project.Name,
		Description: project.Description,
		UpdatedAt:   requiredTimestamptz(time.Now()),
		UpdatedBy:   owner,
	}
	if name != nil {
		params.Name = *name
	}
	if description != nil {
		params.Description = nonEmptyText(description)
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

// RemoveGoal takes a goal out of a project, unless it's the last one.
func (s *ProjectService) RemoveGoal(ctx context.Context, owner, projectID, goalID pgtype.UUID) error {
	view, err := s.Get(ctx, owner, projectID)
	if err != nil {
		return err
	}
	in := false
	for _, g := range view.Goals {
		if g.ID == goalID {
			in = true
		}
	}
	if !in {
		return nil
	}
	if len(view.Goals) == 1 {
		return ErrProjectNeedsGoal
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
