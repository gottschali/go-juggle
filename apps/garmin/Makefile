# The Garmin app. Needs Java, Python and the Connect IQ SDK with the devices' files.
#   make build                    compile the test version for DEVICE into bin/
#   make build DEVICE=fr970
#   make build LOG=https://...    for another log than juggle.ch, see README.md
#   make install                  build, then copy it to the watch on USB
#   make package                  the version for Garmin's store, for all watches
#   make beta                     the test version for the store, which only you can see
#   make recordings               copy the wrist recordings of today off the watch
#   make recordings SINCE=2026-12-20
#   make test                     run the app's code in Node
#   make count                    count the catches of the recordings

DEVICE ?= fenix7xpro
LOG ?= https://juggle.ch
# Signs the app. The store takes an update only with the key of the first version.
KEY ?= developer_key
SDK = $(shell cat $(HOME)/.Garmin/ConnectIQ/current-sdk.cfg)
TMPDIR ?= /tmp
COMPILE = java -Djava.awt.headless=true -Djava.io.tmpdir=$(TMPDIR) -jar "$(SDK)/bin/monkeybrains.jar" \
  -f bin/app.jungle -y $(KEY) -w -l 3

.PHONY: build package beta install recordings test count

build: $(KEY)
	python3 prepare.py test "$(LOG)"
	$(COMPILE) -d $(DEVICE) -o bin/juggle-$(DEVICE).prg

package: $(KEY)
	python3 prepare.py store "$(LOG)"
	$(COMPILE) -e -r -o bin/go-juggle.iq

beta: $(KEY)
	python3 prepare.py test "$(LOG)"
	$(COMPILE) -e -r -o bin/go-juggle-beta.iq

developer_key:
	openssl genrsa 4096 | openssl pkcs8 -topk8 -nocrypt -outform DER -out $@

install: build
	bash install.sh bin/juggle-$(DEVICE).prg

recordings:
	bash fetch-recordings.sh $(SINCE)

test:
	node --test test/*.test.mjs

# Needs recordings with labels, see README.md.
count:
	uv run --quiet read_recording.py --labelled recordings/*.fit | node test/recordings.mjs
