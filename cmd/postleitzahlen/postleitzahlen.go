// experiment: find swiss postleitzahlen (postal codes) that are valid siteswaps
package main

import (
	"encoding/csv"
	"fmt"
	"os"
	"slices"
	"strconv"
	"strings"

	"github.com/gottschali/go-juggle/internal/service"
	"github.com/gottschali/go-juggle/pkg/siteswap"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}

// returns all unique uniqueRotations of a string
func uniqueRotations(s string) []string {
	// e.g. 1234 -> 1234, 2341, 3412, 4123
	rotations := make([]string, len(s))
	for i := range s {
		rotations[i] = s[i:] + s[:i]
	}
	slices.Sort(rotations)
	return slices.Compact(rotations)
}

type zipInfo struct {
	Ort    string
	Kanton string
}

func readSchweizerPostleitzahlen(path string) map[string]zipInfo {
	file, err := os.Open(path)
	check(err)
	reader := csv.NewReader(file)
	reader.Comma = ';'
	_, err = reader.Read() // skip header line
	check(err)
	res := make(map[string]zipInfo)
	for {
		record, err := reader.Read()
		if err != nil {
			break // EOF or error
		}
		if len(record) < 3 {
			panic(fmt.Sprintf("Invalid record: %v", record))
		}
		zip := record[0]
		if len(zip) != 4 {
			panic(fmt.Sprintf("Invalid zip code length: %s", zip))
		}
		res[zip] = zipInfo{
			Ort:    record[1],
			Kanton: record[2],
		}
		if verbose {
			fmt.Printf("%s, %s, %s\n", zip, record[1], record[2])
		}
	}
	return res
}

func genPostleitzahlSiteswaps() []string {
	// a pattern o period 4 can have at most how many props?
	// well mostly limited by max height, in this case 9 (9999)
	// it can only have 1 props (1111), so for completeness we
	// consider 1-9 props
	siteswaps := []string{}
	for n := 1; n <= 9; n++ {
		res, err := service.NewSiteswapService().GeneratePatterns(
			service.GenerateParams{
				Props:  strconv.Itoa(n),
				Height: "0-9",
				Period: "4-4",
			})
		check(err)
		for _, s := range res.Siteswaps {
			rots := uniqueRotations(s.Notation)
			siteswaps = append(siteswaps, rots...)
			if verbose {
				fmt.Println(s.Notation, "with rotations", rots[1:])
			}
		}
	}
	slices.Sort(siteswaps)
	return siteswaps
}

var verbose = false

func main() {
	// verbose flag
	if len(os.Args) > 1 && os.Args[1] == "--verbose" {
		verbose = true
		fmt.Println("Generating postleitzahl siteswaps with verbose output...")
	}
	siteswaps := genPostleitzahlSiteswaps()
	fmt.Println("Found", len(siteswaps), "theoretically valid postleitzahl siteswaps out of ", 10_000-1_000)

	// https://rechnerli.ch/postleitzahlen-schweiz/
	path := "./data/Postleitzahlen-Schweiz.csv"
	postleizahlen := readSchweizerPostleitzahlen(path)
	fmt.Println("Read", len(postleizahlen), "swiss postleitzahlen from", path)

	// merge the two
	matched := 0
	bySiteswap := make(map[string][]zipInfo)
	byKanton := make(map[string][]string)
	fmt.Println(strings.Repeat("=", 80))
	f, err := os.Create("./data/Siteswap-Postleitzahlen.csv")
	check(err)
	defer func() {
		check(f.Close())
	}()

	w := csv.NewWriter(f)
	for _, s := range siteswaps {
		if zip, ok := postleizahlen[s]; ok {
			n, err := siteswap.NewVanilla(s)
			check(err)
			n.Normalize()
			s2 := n.String()
			fmt.Printf("%s; %s; %s; %s\n", s, zip.Ort, zip.Kanton, s2)
			err = w.Write([]string{s, zip.Ort, zip.Kanton, s2})
			check(err)
			matched++
			bySiteswap[s2] = append(bySiteswap[s2], zip)
			byKanton[zip.Kanton] = append(byKanton[zip.Kanton], s2)
		}
	}
	w.Flush()
	fmt.Println(strings.Repeat("=", 80))
	for s, zips := range bySiteswap {
		fmt.Printf("%s: ", s)
		for _, zip := range zips {
			fmt.Printf("%s (%s), ", zip.Ort, zip.Kanton)
		}
		fmt.Print("\n")
	}
	fmt.Println(strings.Repeat("=", 80))
	for k, sites := range byKanton {
		fmt.Printf("%s: ", k)
		for _, s := range sites {
			fmt.Printf("%s, ", s)
		}
		fmt.Print("\n")
	}

	fmt.Println("Could find corresponding postleitzahl for ", matched, "siteswaps.")
}
