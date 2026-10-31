// Command vapidkey makes the key pair the server sends web push with
// (#224), printed as the environment the server reads it from.
//
//	go run ./cmd/vapidkey
package main

import (
	"fmt"
	"log"

	"github.com/gottschali/go-juggle/internal/webpush"
)

func main() {
	priv, pub, err := webpush.GenerateKey()
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("VAPID_PRIVATE_KEY=%s\n", priv)
	fmt.Println("VAPID_SUBJECT=mailto:you@example.com")
	fmt.Printf("# The public key, which the server hands browsers itself: %s\n", pub)
}
