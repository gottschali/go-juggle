package apiwire

// CredentialsInputBody is an account's email and password, to log in with.
type CredentialsInputBody struct {
	Email    string `json:"email" format:"email" doc:"Account email"`
	Password string `json:"password" doc:"Account password"`
}

// LoginOutputBody is the account a login (or a registration) made a
// session for; the session itself is the Set-Cookie header beside it.
type LoginOutputBody struct {
	ID    ID     `json:"id" doc:"User id"`
	Email string `json:"email" doc:"User email"`
}

// UserOutputBody is the session's user.
type UserOutputBody struct {
	ID        ID     `json:"id" doc:"User id"`
	Email     string `json:"email" doc:"User email; empty for a guest"`
	Username  string `json:"username" doc:"Public handle"`
	IsGuest   bool   `json:"isGuest" doc:"A visitor's account with no email or password yet; its data is kept by the session cookie alone"`
	IsAdmin   bool   `json:"isAdmin" doc:"May use the admin panel"`
	CreatedAt Time   `json:"createdAt" doc:"When the account was created"`
}
