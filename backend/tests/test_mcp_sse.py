"""v90 · MCP SSE 传输层测试（与 stdio 共用 handle() 协议分发）。"""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_messages_without_session_is_rejected():
    r = client.post("/api/mcp/messages?session_id=does-not-exist",
                    json={"jsonrpc": "2.0", "id": 1, "method": "ping"})
    assert r.status_code == 404


def test_sse_route_is_registered_and_shares_protocol_dispatch():
    """SSE 是无限流，TestClient 不适合读完整响应；只验路由注册与共享 handle()。"""
    paths = {getattr(r, "path", "") for r in app.routes}
    assert "/api/mcp/sse" in paths and "/api/mcp/messages" in paths
    import mcp_server

    req = {"jsonrpc": "2.0", "id": 7, "method": "tools/list"}
    resp = mcp_server.handle(req)
    assert resp["id"] == 7
    assert len(resp["result"]["tools"]) == 2
