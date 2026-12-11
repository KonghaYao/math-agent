# math-mcp-files

只读文件系统 MCP。文件访问全部经过 `@struktoai/mirage-node` 的
`DiskVFS` + `Workspace` session；MCP 层只暴露两个只读工具：

- `read_text_file({path})`
- `list_directory({path})`

服务使用官方 `@modelcontextprotocol/sdk` 的 `McpServer` +
`StreamableHTTPServerTransport`，在 `/mcp` 提供无状态（stateless）HTTP MCP，
JSON response 模式；`GET /healthz` 供容器健康检查。

## Mirage 挂载

```text
宿主机 .archive/37/public  ->  容器 /workspace/case  (只读 bind mount)
                                    |
Mirage DiskVFS(root=/workspace) -> virtual mount /workspace (MountMode.READ)
                                    |
MCP tool path /workspace/case/... 或 case/...
```

`server.mjs` 在启动时执行：

```js
const disk = new DiskVFS({root: '/workspace'})
const workspace = new Workspace({'/workspace': [disk, MountMode.READ]})
const session = await workspace.session('mcp-files')
await session.vfs.read('/workspace/case/TASK.md')
```

`mkdir`/`write`/`unlink` 等写操作由 `MountMode.READ` 拒绝；工具本身只调用
`session.vfs.stat`、`session.vfs.read` 和 `session.vfs.readdir`。

## 构建

Node 版本要求（Mirage engines）：`^22.20 || ^24.12 || >=25`。
`node:24-bookworm-slim` 实测为 v24.22.3，满足要求。

```sh
cd v4/mcp-filesystem
docker build -t math-mcp-files .
```

镜像内执行 `npm ci --omit=dev`，不复制宿主 `node_modules`。

## 运行

```sh
docker run -d --name math-mcp-files \
  -p 127.0.0.1:18081:18081 \
  -v "$PWD/../../.archive/37/public:/workspace/case:ro" \
  -e FILES_ROOT=/workspace \
  math-mcp-files
```

本机 18081 已被其他容器占用，本次端到端实测使用
`-p 127.0.0.1:18084:18081`；容器内端口始终是 18081。

容器内路径：

- `FILES_ROOT=/workspace`（Mirage DiskVFS 根，默认值）
- 题面目录挂在 `/workspace/case`
- MCP endpoint：`http://<host>:18081/mcp`
- 健康检查：`http://<host>:18081/healthz`

若 MCP 容器与 Peri 网关容器在同一 Docker 网络，网关侧使用
`http://math-mcp-files:18081/mcp`；若跨网络，可使用
`http://host.docker.internal:18081/mcp`（Docker Desktop）。两种方式都要求
MCP 容器端口可达。

## 工具契约

### `read_text_file`

参数：

| 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `path` | string | 是 | `/workspace/case/TASK.md` 或 `case/TASK.md` |

返回：单个 `text` content，内容为 UTF-8 文件全文。默认上限 1 MiB
（`MAX_BYTES`）。非普通文件、非 UTF-8、超限均返回 `isError: true`。

### `list_directory`

参数：

| 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `path` | string | 否 | 默认 `.`，即 `/workspace` |

返回每行一个条目：`file <name>` 或 `dir  <name>/`。

## 安全边界

1. **只读**：Mirage mount 为 `MountMode.READ`；服务不注册任何写工具。
2. **路径限制**：只接受 `/workspace` 下路径或相对路径；拒绝其他绝对路径、
   NUL 字节和任何 `..` 段。
3. **符号链接**：Mirage `DiskVFS` 的 `resolveInside` 拒绝 root 以下任何
   符号链接组件，`readdir` 也不列出 host symlink，避免逃逸到
   `/etc/passwd` 等宿主文件。
4. **不暴露宿主 fs**：文件内容只经 Mirage session/VFS 返回；Node `fs` 只由
   `DiskVFS` / `DiskAccessor` 内部使用。
5. **错误信息**：工具错误只包含虚拟路径，不返回宿主绝对路径或文件内容。
6. **无认证**：MCP 端点本身不带认证，部署时应只绑定回环地址或放在可信
   网关/网络之后。

## 测试

```sh
cd v4/mcp-filesystem
npm test
```

`test.mjs` 会：

- 用 `.archive/37/public` 构造 `/workspace/case` 夹具（临时目录，位于
  `v4/.exp/`，测试后删除）；
- 启动真实 `server.mjs`（随机端口）；
- 通过官方 MCP client 调 `tools/list`、`read_text_file`（TASK.md 第一行、
  Problem.lean 全文）、`list_directory`；
- 验证 `../`、`/etc/passwd`、`/workspace/../...` 和 host symlink 均被拒绝。

## 与 Mini 会话的配合

Mini 侧由 `PERI_MCP_FILES_URL` 决定是否声明 MCP：

```json
{
  "type": "mcp",
  "server_label": "case_files",
  "transport": {"type": "http", "server_url": "http://math-mcp-files:18081/mcp"},
  "require_approval": "never",
  "allowed_tools": ["read_text_file", "list_directory"],
  "defer_loading": false
}
```

`MINI_FILE_MODE=1` 时 prompt 不内嵌 `Problem.lean`/`TASK.md` 全文，只要求
agent 通过 `case_files` 读取 `/workspace/case/TASK.md` 与
`/workspace/case/Problem.lean`。
