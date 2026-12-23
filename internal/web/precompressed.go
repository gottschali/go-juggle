package web

import (
	"mime"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
)

// serveBrotli sends the Brotli copy of the file at path (path + ".br", which
// apps/web/scripts/precompress.mjs writes into the build) to a client that
// accepts Brotli, and reports whether it did. Compressed once at the highest
// quality, the WASM module is a third smaller than the gzip or zstd that
// compress writes on the fly, which leaves a response that already has a
// Content-Encoding alone (and adds the Vary header for both).
func serveBrotli(w http.ResponseWriter, r *http.Request, files http.FileSystem, path string) bool {
	contentType := mime.TypeByExtension(filepath.Ext(path))
	if contentType == "" || !acceptsBrotli(r.Header) {
		return false
	}
	f, err := files.Open(path + ".br")
	if err != nil {
		return false
	}
	defer func() { _ = f.Close() }()
	info, err := f.Stat()
	if err != nil || info.IsDir() {
		return false
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Encoding", "br")
	http.ServeContent(w, r, path, info.ModTime(), f)
	return true
}

// acceptsBrotli reports whether the request's Accept-Encoding lists br
// without ruling it out with q=0.
func acceptsBrotli(h http.Header) bool {
	for _, v := range h.Values("Accept-Encoding") {
		for part := range strings.SplitSeq(v, ",") {
			coding, params, _ := strings.Cut(part, ";")
			if !strings.EqualFold(strings.TrimSpace(coding), "br") {
				continue
			}
			q, ok := strings.CutPrefix(strings.TrimSpace(params), "q=")
			if !ok {
				return true
			}
			weight, err := strconv.ParseFloat(q, 64)
			return err == nil && weight > 0
		}
	}
	return false
}
