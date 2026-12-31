package apiwire

import "time"

// PracticeLogBody is a practice log as the API answers with it.
type PracticeLogBody struct {
	ID              ID       `json:"id"`
	SessionID       ID       `json:"sessionId" nullable:"true"`
	TrickID         ID       `json:"trickId"`
	Metric          string   `json:"metric"`
	Grain           string   `json:"grain"`
	Attempts        int32    `json:"attempts"`
	SumValue        *float64 `json:"sumValue"`
	MaxValue        *float64 `json:"maxValue"`
	MinValue        *float64 `json:"minValue"`
	PerformedAt     Time     `json:"performedAt"`
	Side            *string  `json:"side" enum:"left,right" doc:"The hand a one-sided (even period) pattern was done on, null if not said"`
	Prop            *string  `json:"prop" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"What the log was juggled with, null if not said: it then counts as the trick's prop"`
	DurationSeconds *float64 `json:"durationSeconds" doc:"On a catches log measured both ways: the time the run took, in seconds; null for a log that measures one thing only"`
	PyramidRunID    ID       `json:"pyramidRunId" nullable:"true" doc:"The pyramid run the log was made in, null for any other log"`
	PyramidRow      *int16   `json:"pyramidRow" doc:"The pyramid row it was made in, 0 the base; null outside a pyramid"`
	BestUnconfirmed bool     `json:"bestUnconfirmed" doc:"A watch counted this run as a new best. It counts towards the totals, but as a best only once the juggler confirms it"`
	CreatedAt       Time     `json:"createdAt"`
	UpdatedAt       Time     `json:"updatedAt"`
}

// CreatePracticeLogRequest is a new practice log: its id, minted by the
// client, the trick, and what the run or runs made.
type CreatePracticeLogRequest struct {
	ID              NewID     `json:"id"`
	SessionID       ID        `json:"sessionId,omitzero"`
	TrickID         ID        `json:"trickId"`
	Metric          string    `json:"metric" enum:"catches,duration"`
	Grain           string    `json:"grain" enum:"observation,summary"`
	Attempts        int32     `json:"attempts" minimum:"1"`
	SumValue        *float64  `json:"sumValue,omitempty"`
	MaxValue        *float64  `json:"maxValue,omitempty"`
	MinValue        *float64  `json:"minValue,omitempty"`
	PerformedAt     time.Time `json:"performedAt"`
	Side            string    `json:"side,omitempty" enum:"left,right" doc:"The hand a one-sided (even period) pattern was done on"`
	Prop            string    `json:"prop,omitempty" enum:"balls,clubs,rings,diabolo,poi,hoop,bounce,plates,other" doc:"What the log was juggled with; left out, it counts as the trick's prop"`
	DurationSeconds *float64  `json:"durationSeconds,omitempty" exclusiveMinimum:"0" doc:"On a catches log: the time the run took as well, in seconds, for a run measured both ways"`
	PyramidRunID    ID        `json:"pyramidRunId,omitzero" doc:"The pyramid run a made rep or a top run was logged in"`
	PyramidRow      *int16    `json:"pyramidRow,omitempty" minimum:"0" doc:"The row of that run, 0 the base"`
}
