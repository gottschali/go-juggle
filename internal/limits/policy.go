// Package limits defines the account quotas and request allowances for Go Juggle.
package limits

import "time"

// Per-account allowances. Storage counts live rows, and feedback counts
// successful submissions in the rolling window, including resolved ones.
const (
	PersonalTricks         = 10_000
	PracticeLogs           = 1_000_000
	UnsortedRuns           = 10_000
	FeedbackPerAccount     = 50
	FeedbackWindow         = 24 * time.Hour
	PublicationsPerAccount = 10
	PublicationWindow      = 24 * time.Hour
)

// Failed password log-ins, from one address and against one email. Successful
// ones don't count.
const (
	FailedLoginsPerIP    = 100
	FailedLoginsPerEmail = 20
	FailedLoginWindow    = time.Hour
)

// Codes of watches to pair that nobody waits with, from one account: enough to
// mistype, too few to guess somebody else's.
const (
	WrongPairingCodes      = 20
	WrongPairingCodeWindow = time.Hour
)

// NetworkRule limits attempts from one address and across a server process.
type NetworkRule struct {
	Action           string
	PerIP, PerServer int
	Window           time.Duration
	IncludeGuests    bool
}

// Network allowances for unauthenticated requests and, for feedback, guests.
var (
	GuestCreation = NetworkRule{Action: "starting guest accounts", PerIP: 20, PerServer: 500, Window: time.Hour}
	// Includes guests, whose upgrade makes an account too.
	Registration    = NetworkRule{Action: "creating accounts", PerIP: 30, PerServer: 1000, Window: time.Hour, IncludeGuests: true}
	VisitorFeedback = NetworkRule{Action: "sending feedback", PerIP: 50, PerServer: 1000, Window: FeedbackWindow, IncludeGuests: true}
	// Each ceremony is a row for a few minutes. The log-in page starts one
	// on every visit, for the passkey autofill.
	PasskeyCeremonies = NetworkRule{Action: "starting passkey sign-ins", PerIP: 300, PerServer: 20_000, Window: time.Hour}
	DevicePairing     = NetworkRule{Action: "pairing devices", PerIP: 60, PerServer: 5000, Window: time.Hour}
	// A device asks every five seconds for up to ten minutes.
	DeviceTokens = NetworkRule{Action: "asking for device tokens", PerIP: 2000, PerServer: 200_000, Window: time.Hour}
)
