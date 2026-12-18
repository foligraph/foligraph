---
id: "999eb387-2007-42e9-89b3-ad11b270cf2f"
type: "fitness-fn"
label: "Studio local only"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
measure: "rt-studio-loopback"
metrics: "studio.listen.non_loopback == 0"
scope: "atomic"
trigger: "pull-request"
---

With no authentication of its own, the Studio (and a networked MCP transport, if any) must listen on the loopback interface only, so a local working copy is never exposed to the network. Sensor rt-studio-loopback starts `foligraph studio --port 0` on a fixture copy and `foligraph-mcp`, lists the TCP sockets each process listens on (lsof), asks the helper to start on 0.0.0.0, :: and the machine's own addresses, and counts every socket not on loopback and every such address the helper accepts.
