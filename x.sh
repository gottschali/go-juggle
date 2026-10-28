#!/bin/bash
avg_digits() {
    local n="$1" s=0 i
    for ((i=0; i<${#n}; i++)); do s=$((s + ${n:$i:1})); done
    echo $((s / ${#n}))
}


plz_transition() {
    input="cmd/postleitzahlen/data/Siteswap-Postleitzahlen.csv"
    for avg in {1..9}; do
        echo "=== Average $avg ==="
        cat "$input" | cut -d "," -f 1 | awk -v target="$avg" '{
            sum = 0; 
            for(i=1; i<=length($0); i++) sum += substr($0,i,1); 
            if(int(sum/length($0)) == target) print
        }' | time go run ./cmd/siteswap-cli transition
    done
}
