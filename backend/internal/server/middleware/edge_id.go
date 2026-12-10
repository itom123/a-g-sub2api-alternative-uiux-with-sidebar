package middleware

import (
	"context"
	"net/netip"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/Wei-Shaw/sub2api/internal/pkg/requestcorrelation"
	"github.com/gin-gonic/gin"
)

const edgeIDHeader = "X-AG-Edge-Id"

// EdgeID accepts a single UUID only from the socket peer, never a forwarded-IP
// header or the legacy forwarded-IP compatibility setting. Public proxies must
// overwrite client-supplied IDs before this feature is activated.
func EdgeID(trustedProxies []string) gin.HandlerFunc {
	trusted := make([]netip.Prefix, 0, len(trustedProxies))
	for _, value := range trustedProxies {
		value = strings.TrimSpace(value)
		prefix, err := netip.ParsePrefix(value)
		if err != nil {
			address, addressErr := netip.ParseAddr(value)
			if addressErr != nil {
				// Match the server's fail-closed handling of an invalid trust list.
				trusted = nil
				break
			}
			prefix = netip.PrefixFrom(address, address.BitLen())
		}
		trusted = append(trusted, prefix)
	}
	return func(c *gin.Context) {
		if c.Request == nil {
			c.Next()
			return
		}
		values := make([]string, 0, 1)
		for name, entries := range c.Request.Header {
			if strings.EqualFold(name, edgeIDHeader) {
				values = append(values, entries...)
				delete(c.Request.Header, name)
			}
		}
		id := ""
		peer, err := netip.ParseAddrPort(c.Request.RemoteAddr)
		if err == nil && len(values) == 1 {
			address := peer.Addr().Unmap()
			allowed := address.IsLoopback()
			for _, prefix := range trusted {
				allowed = allowed || prefix.Contains(address)
			}
			if allowed {
				id = requestcorrelation.CanonicalEdgeID(values[0])
			}
		}
		c.Writer.Header().Del(edgeIDHeader)
		if id != "" {
			c.Request.Header.Set(edgeIDHeader, id)
			c.Header(edgeIDHeader, id)
		}
		c.Request = c.Request.WithContext(context.WithValue(c.Request.Context(), ctxkey.EdgeID, id))
		c.Next()
	}
}
