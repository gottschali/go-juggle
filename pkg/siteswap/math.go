package siteswap

// choose calculates the binomial coefficient "n choose k",
// which is the number of ways to choose k elements from a set of n elements.
// It is defined as n! / (k! * (n - k)!)
func choose(n, k int) int {
	if k < 0 || k > n {
		return 0
	}
	res := 1.0
	for i := 1; i <= k; i++ {
		res = res * float64(n-k+i) / float64(i)
	}
	return int(res + 0.01)
}
