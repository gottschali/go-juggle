package service

import (
	"bytes"
	"encoding/binary"
	"image"
	"io"

	"golang.org/x/image/riff"

	"golang.org/x/image/webp"
)

// cleanWebP keeps only the chunks needed to decode a still image. Padding
// bytes and unused VP8X flags are normalized before hashing the container.
func cleanWebP(data []byte, limit int) ([]byte, int, int, error) {
	if len(data) < 12 || string(data[:4]) != "RIFF" || string(data[8:12]) != "WEBP" ||
		uint64(binary.LittleEndian.Uint32(data[4:8]))+8 != uint64(len(data)) {
		return nil, 0, 0, ErrInvalidMedia
	}
	clean := append(make([]byte, 0, len(data)), data[:12]...)
	seen := make(map[string]bool, 4)
	for pos := 12; pos < len(data); {
		if len(data)-pos < 8 {
			return nil, 0, 0, ErrInvalidMedia
		}
		tag := string(data[pos : pos+4])
		size := uint64(binary.LittleEndian.Uint32(data[pos+4 : pos+8]))
		padded := size + size%2
		if padded > uint64(len(data)-pos-8) {
			return nil, 0, 0, ErrInvalidMedia
		}
		end := pos + 8 + int(size)
		switch tag {
		case "ANIM", "ANMF":
			return nil, 0, 0, ErrInvalidMedia
		case "VP8X", "VP8 ", "VP8L", "ALPH":
			if seen[tag] {
				return nil, 0, 0, ErrInvalidMedia
			}
			seen[tag] = true
			start := len(clean)
			clean = append(clean, data[pos:end]...)
			if size%2 != 0 {
				clean = append(clean, 0)
			}
			if tag == "VP8X" {
				if pos != 12 || size != 10 || clean[start+8]&0x02 != 0 {
					return nil, 0, 0, ErrInvalidMedia
				}
				// Keep only alpha. Clear metadata, reserved flags and bytes.
				clean[start+8] &= 0x10
				clear(clean[start+9 : start+12])
			}
		}
		pos += 8 + int(padded)
	}
	if seen["VP8 "] == seen["VP8L"] {
		return nil, 0, 0, ErrInvalidMedia
	}
	binary.LittleEndian.PutUint32(clean[4:8], uint32(len(clean)-8))
	config, err := webp.DecodeConfig(bytes.NewReader(clean))
	if err != nil || config.Width < 1 || config.Height < 1 || config.Width > limit || config.Height > limit {
		return nil, 0, 0, ErrInvalidMedia
	}
	// VP8X can declare a smaller canvas than the underlying bitstream. Check
	// the image chunk's dimensions too, before a full decode allocates pixels.
	chunks, err := webPBitstreamConfig(clean)
	if err != nil || chunks.Width != config.Width || chunks.Height != config.Height {
		return nil, 0, 0, ErrInvalidMedia
	}
	image, err := webp.Decode(bytes.NewReader(clean))
	if err != nil || image.Bounds().Dx() != config.Width || image.Bounds().Dy() != config.Height {
		return nil, 0, 0, ErrInvalidMedia
	}
	return clean, config.Width, config.Height, nil
}

// DecodeConfig reports the VP8X canvas when present. Inspect the underlying
// image in a minimal RIFF stream to bound allocations from either header.
func webPBitstreamConfig(data []byte) (image.Config, error) {
	_, chunks, err := riff.NewReader(bytes.NewReader(data))
	if err != nil {
		return image.Config{}, err
	}
	for {
		tag, size, chunk, err := chunks.Next()
		if err != nil {
			return image.Config{}, err
		}
		if string(tag[:]) != "VP8 " && string(tag[:]) != "VP8L" {
			continue
		}
		var header [20]byte
		copy(header[:], "RIFF....WEBP")
		binary.LittleEndian.PutUint32(header[4:8], 12+size+(size%2))
		copy(header[12:16], tag[:])
		binary.LittleEndian.PutUint32(header[16:20], size)
		return webp.DecodeConfig(io.MultiReader(bytes.NewReader(header[:]), chunk))
	}
}
