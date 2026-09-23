# jprime reference runs

These files are the output of [`jprime`](https://github.com/jkboyce/jprime)
version 7.1 (Copyright (C) 1998-2025 Jack Boyce, MIT licensed), in its own
output format. They were produced by

    jprime <objects> <max throw> 1- -count -threads 1 -file <objects>_<max throw>_count

which counts every prime pattern of every period in the juggling graph for that
number of objects and maximum throw height. `-threads 1` keeps the node count
deterministic.

The files named `<objects>_<max throw>_x<throws>_count` add jprime's `-x` flag
to exclude throw values, for example

    jprime 3 7 1- -count -x 2 4 -threads 1 -file 3_7_x24_count

`search_test.go` uses them as golden data for the Go port of the search. The
header gives the graph size, shift cycle counts and period bound, the `counts`
section gives the number of prime patterns at each period, and
`nodes completed` is the size of the search tree, which the port has to match
exactly to count as faithful.

Only the runs small enough to reproduce in a test are kept here; the upstream
repository has many more, including searches that ran for months.
