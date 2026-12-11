package limits

import (
	"fmt"
	"time"

	"golang.org/x/text/language"
	"golang.org/x/text/message"
)

// StorageError describes a write exceeding a live-row quota.
type StorageError struct {
	Resource string
	Capacity int
}

func (e StorageError) Error() string {
	return message.NewPrinter(language.English).Sprintf("This action would exceed your account limit of %d %s. Delete some %s and try again.", e.Capacity, e.Resource, e.Resource)
}

// RateError describes a temporary refusal and the wait until capacity returns.
type RateError struct {
	Action     string
	Scope      string
	Capacity   int
	Window     time.Duration
	RetryAfter time.Duration
}

func (e RateError) Error() string {
	window := fmt.Sprintf("%g hours", e.Window.Hours())
	if e.Window == time.Hour {
		window = "hour"
	}
	minutes := max(1, int((e.RetryAfter+time.Minute-1)/time.Minute))
	delay := fmt.Sprintf("%d minutes", minutes)
	switch {
	case minutes == 1:
		delay = "1 minute"
	case minutes == 60:
		delay = "1 hour"
	case minutes > 60:
		delay = fmt.Sprintf("about %d hours", (minutes+59)/60)
	}
	return fmt.Sprintf("The limit for %s is %d per %s %s. Try again in %s.", e.Action, e.Capacity, window, e.Scope, delay)
}
