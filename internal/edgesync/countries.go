package edgesync

// countryCentroids holds rough geographic centres of the countries that
// host juggling events, the last resort for placing an event. They are
// approximate by design and the pin says so.
var countryCentroids = map[string][2]float64{
	"ar": {-34.0, -64.0}, "at": {47.5, 14.5}, "au": {-25.7, 134.5}, "be": {50.6, 4.7},
	"bg": {42.7, 25.5}, "br": {-10.8, -52.9}, "by": {53.7, 27.9}, "ca": {56.1, -106.3},
	"ch": {46.8, 8.2}, "cl": {-33.5, -70.7}, "cn": {35.0, 103.0}, "co": {4.6, -74.1},
	"cr": {9.9, -84.1}, "cz": {49.8, 15.5}, "de": {51.2, 10.4}, "dk": {56.0, 10.0},
	"ee": {58.7, 25.5}, "es": {40.2, -3.6}, "fi": {64.0, 26.0}, "fr": {46.6, 2.5},
	"gb": {54.0, -2.5}, "gr": {39.0, 22.0}, "hk": {22.3, 114.2}, "hr": {45.1, 15.2},
	"hu": {47.2, 19.4}, "id": {-2.5, 118.0}, "ie": {53.2, -8.2}, "il": {31.4, 35.0},
	"in": {22.9, 79.6}, "is": {64.9, -18.6}, "it": {42.8, 12.6}, "jp": {36.2, 138.3},
	"kr": {36.5, 127.9}, "lt": {55.3, 23.9}, "lu": {49.8, 6.1}, "lv": {56.9, 24.9},
	"mx": {23.6, -102.5}, "my": {4.2, 102.0}, "nl": {52.2, 5.6}, "no": {61.0, 9.0},
	"nz": {-41.5, 172.8}, "pe": {-9.2, -75.0}, "ph": {12.9, 122.0}, "pl": {52.1, 19.4},
	"pt": {39.6, -8.0}, "ro": {45.9, 25.0}, "rs": {44.0, 21.0}, "ru": {61.5, 105.3},
	"se": {62.0, 15.0}, "sg": {1.35, 103.8}, "si": {46.1, 14.8}, "sk": {48.7, 19.7},
	"th": {15.9, 100.9}, "tr": {39.0, 35.2}, "tw": {23.7, 121.0}, "ua": {49.0, 31.4},
	"us": {39.8, -98.6}, "uy": {-32.8, -56.0}, "za": {-29.0, 24.0},
}

// CountryCentroid returns the approximate centre of an ISO country code.
func CountryCentroid(code string) (lat, lng float64, ok bool) {
	c, ok := countryCentroids[code]
	return c[0], c[1], ok
}
