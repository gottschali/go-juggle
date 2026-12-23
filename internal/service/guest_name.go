package service

import (
	"math/rand/v2"
	"strconv"
	"strings"
)

// A guest's username is three juggling words, one from each list in turn,
// so it reads as a style, a thing done and a someone doing it:
// "Lazy-Tennis-Killerbunny". The lists began as issue #468's words.
var (
	guestNameStyles = strings.Fields(`
		lazy wimpy inverted sprung reverse prime sync overhead outside half
		flash multiplex self contact popcorn blind behind under backward fake
		flat chaotic dizzy wobbly sneaky sleepy grumpy mighty tiny giant fancy
		secret`)
	guestNameThings = strings.Fields(`
		ball toss catch throw poi drop props flow bounce siteswap backcross
		shower cascade balance qualify column doubles triples pancakes ring
		endurance period juggle shuffle feed line pass heff zip zap prechac
		beat cross hold numbers squeeze chops flourish tennis flats singles
		alberts treblas takeout follow mess fire mills tomahawk kickup headroll
		pirouette slam fakeout statue club rings scarves staff hoop hat plate
		devilstick cigarbox fourcount ultimate async 441 531 744`)
	guestNameDoers = strings.Fields(`
		artist penguin robot gladiator killerbunny manipulator factory circus
		helicopter windmill fountain rolabola diabolo triangle claw box ladder
		torch beanbag yoyo snake stage fork bookends holygrail whynot juggler
		jester clown busker acrobat wizard specialist octopus otter sealion
		squirrel monkey goblin machine engine orbit`)
)

// maxUsernameLen is the longest username users_username_format allows.
const maxUsernameLen = 20

// guestNameSuffixLen is room left for the number a numbered guest name ends in.
const guestNameSuffixLen = 3

// guestUsername draws a guest's username: three words (see guestNameStyles),
// capitalized and joined by dashes, within users_username_format. A
// numbered one ends in a number below 1000, for when the plain names drawn
// were taken. The names are not secret, so math/rand is enough.
func guestUsername(numbered bool) string {
	limit := maxUsernameLen
	if numbered {
		limit -= guestNameSuffixLen
	}
	for {
		words := []string{pick(guestNameStyles), pick(guestNameThings), pick(guestNameDoers)}
		for i, w := range words {
			words[i] = strings.ToUpper(w[:1]) + w[1:]
		}
		name := strings.Join(words, "-")
		if len(name) > limit {
			continue
		}
		if numbered {
			name += strconv.Itoa(rand.IntN(1000))
		}
		return name
	}
}

func pick(words []string) string {
	return words[rand.IntN(len(words))]
}
