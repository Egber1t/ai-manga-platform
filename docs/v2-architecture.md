# AI Manga Platform - V2 Web SaaS 架构规划

> 更新时间：2026-04-20  
> 状态：产品流程确认，进入 Web SaaS 骨架落地阶段

## 1. 产品定位

AI Manga Platform 是面向 MCN 编导团队的内部 Web SaaS 工具。

目标不是重做 `anime-video-production` skill 的创作逻辑，而是把原来的本地 skill/CLI 工作流搬到网页里，让编导在浏览器中逐步触发每个生产环节，后端负责调用模型 API、记录状态、做 Gate 检查和沉淀项目数据。

核心变化：

- 原流程不变：规划、剧本、台词、素材、视频、结算、转场、合集仍然按原 skill 的生产顺序执行。
- 执行形态变化：从本地 skill/CLI 变成 Web SaaS。
- 视频生成变化：把即梦 CLI 换成 Volcengine Seedance 2.0 Fast API。
- 图片生成保留：使用 Volcengine SeedDream。
- 文件存储策略变化：不接 OSS，Volcengine 返回的临时 CDN URL 存 DB，前端展示并提供下载按钮，编导下载到本地电脑磁盘。

## 2. 外部模型与 API

所有 AI 图片/视频生成都走 Volcengine，共用同一个 `volcengine_api_key`。

### 2.1 图片生成

图片生成使用 SeedDream。

用途：

- 角色图生成：`text2image`
- 场景图生成：`text2image`
- 三视图/参考图生成：`image2image`

`image2image` 需要用户上传参考图。参考图只需要存服务器临时目录，用于提交 Volcengine API，不作为长期资产存储。

### 2.2 视频生成

视频生成使用 Seedance 2.0 Fast。

用途：

- 视频分镜：`multimodal2video`
- 视频转场：`frames2video`
- 状态查询：`query_result`

约束：

- Seedance 2.0 Fast 并发限制按 3 处理。
- 后端必须保证同一时刻最多提交 3 个 Seedance 视频任务。
- 多个视频任务进入队列，前端展示排队、生成中、成功、失败状态。

### 2.3 存储策略

不接 OSS。

Volcengine 生成结果返回临时 CDN URL 后：

- 后端把 URL、任务状态、原始响应、过期时间记录到 DB。
- 前端直接用 URL 预览图片/视频。
- 前端提供下载按钮。
- 编导必须及时把最终素材下载到本地电脑磁盘保存。CDN URL 过期后不承诺可恢复，只能提示重新生成或重新下载新的结果。
- 系统侧需要把生成后的三视图、人物素材图、场景素材图保存到服务器对应素材文件夹，作为 Web SaaS 的素材资产副本。

例外：

- `image2image` 的参考图上传到服务器临时目录。
- 临时目录文件只服务于一次 API 调用或短期重试，后续可定期清理。
- 仅用户上传的参考图按临时文件处理；AI 生成的三视图、人物图、场景图需要保留。

## 3. 用户与权限

### 3.1 角色

| 角色 | 权限 |
| --- | --- |
| `editor` | 只能查看和操作自己 `owner_id` 下的项目 |
| `admin` | 可查看所有项目，可代管项目，可管理用户和任务 |

### 3.2 认证方案

最终方案：自建 JWT。

选择原因：

- 面向中国大陆用户，避免依赖可能访问不稳定的海外认证服务。
- 自部署一台 ECS 即可跑完整系统：FastAPI、PostgreSQL、前端、任务 worker。
- 不依赖第三方认证服务。
- 登录、用户管理、token 签发、token 校验都由 FastAPI 自己实现。

后端目标方案：

- 用户账号存储在 `user_profiles`。
- 密码使用安全哈希保存，例如 `password_hash`。
- 登录成功后 FastAPI 签发 JWT access token。
- 前端在 API 请求中携带 `Authorization: Bearer <token>`。
- 后端校验 JWT 后读取 `user_id`、`role`、`is_active`。
- `is_active=false` 的用户禁止登录和调用业务 API。

账号创建策略：

- 不提供公开注册。
- 删除 `/register` 页面。
- 当前代码中不应再保留 `/register` 页面或公开注册入口；后续也不再作为待实现项。
- 仅 admin 可在后台创建员工账号或重置初始密码。
- 员工拿到账号后登录系统，后续可支持首次登录改密码。
- 初始 admin 账号由系统启动/初始化脚本生成，并把一次性初始账号信息保存为本地 `.txt` 文件，交付后由管理员首次登录再修改密码。

MVP 过渡方案：

- 当前代码仍使用 `X-User-Id` header。
- 后续应替换为自建 JWT，避免前端伪造用户 ID。

### 3.3 用户表目标字段

`user_profiles`：

| 字段 | 说明 |
| --- | --- |
| `id` | 系统用户 id |
| `email` | 用户邮箱，唯一登录标识 |
| `display_name` | 展示名 |
| `password_hash` | 密码哈希 |
| `role` | `editor` 或 `admin` |
| `is_active` | 是否启用 |
| `created_at` | 创建时间 |

离职处理：

- 不删除账号。
- 设置 `is_active=false`。
- 项目 `owner_id` 不转移，admin 可代管。

## 4. 核心生产流程

系统保留原 skill 的 8 步流水线，但明确区分两类控制点：

- Gate（自动门禁）：skill 里的规则检查逻辑，后端自动跑，结果展示给用户。
- 人工审核卡点：用户必须点“通过”或“确认”按钮才能进入下一步的强制暂停点。
- 撤回与重生成：用户可撤回已确认的审核结果，或重新生成剧本、台词、素材、视频。重新生成应创建新的任务版本并保留历史记录，不直接覆盖旧结果。

MCN 客户要求人为干预只有 3 个卡点，其余环节全自动。

```text
阶段                         自动 Gate                 需要用户交互吗
规划                         -                         否
剧本+台词                    Gate0                    是：卡点1/2 用户审核通过
素材生成                     Gate1                    是：卡点3 用户 4 选 1
视频生成前                   Gate2 自动扫描            否，失败则阻断
视频生成                     -                         否
结算                         Gate3 自动时间线检查      否，失败则阻断
转场                         -                         否
合集                         -                         否，系统给 ffmpeg concat 清单
```

顺序：

```text
规划 -> 剧本+台词 -> Gate0 -> [卡点1/2 用户审核通过]
     -> 素材生成 -> Gate1 -> [卡点3 用户选图]
     -> 视频生成前 Gate2 自动扫描 -> 视频生成 -> 结算
     -> Gate3 自动时间线检查 -> 转场 -> 合集
```

### 4.1 规划

编导创建项目，填写或导入：

- 世界观
- 主角/反派/配角设定
- 风格关键词
- 章节规划
- 集数范围
- 禁用规则
- 镜头和台词偏好

数据落在：

- `projects.series_bible`
- `projects.book_rules`
- `projects.current_focus`
- `characters`
- `scenes`
- `user_style_memory`

### 4.2 剧本

每一集生成或录入结构化剧本。

数据落在：

- `episodes.screenplay`
- `episodes.screenplay_meta`
- `segments`

### 4.3 台词

每一集生成或录入台词表。

数据落在：

- `episodes.dialogue_sheet`
- `user_style_memory.dialogue_style_edits`
- `user_style_memory.style_preferences`

### 4.4 Gate0：剧本与台词检查

自动检查：

- 章节是否一致
- 反派等级是否越界
- 台词密度是否合理
- 重复表达是否过多
- 上下集承接是否明确
- 禁用规则是否触发

数据落在：

- `gate_results`

### 4.5 素材生成

调用 SeedDream 生成角色图、场景图、三视图或参考图变体。

任务类型：

- `character_text2image`
- `scene_text2image`
- `reference_image2image`

数据落在：

- `assets`
- `generation_tasks`

文件落点：

- 人物素材图保存到服务器素材角色目录。
- 三视图保存到服务器素材角色目录。
- 场景素材图保存到服务器素材场景目录。
- 用户上传参考图只进入临时目录，不作为长期资产保存。

### 4.6 Gate1：素材检查

自动检查：

- 角色外观锚点是否一致
- 场景色温和设定是否一致
- 必要角色/场景素材是否齐全
- 素材是否被编导选中

数据落在：

- `gate_results`
- `assets.is_selected`

### 4.7 视频提示词 + 视频生成

系统根据剧本、台词、角色图、场景图、风格规则生成视频提示词。

编导确认后，调用 Seedance 2.0 Fast：

- 分镜视频：`multimodal2video`
- 转场视频：`frames2video`

后端记录：

- Volcengine task id
- 请求 payload
- 查询状态
- 返回 CDN URL
- 错误信息
- 消耗额度

数据落在：

- `segments.video_prompt`
- `segments.video_status`
- `segments.video_task_id`
- `segments.video_url`
- `generation_tasks`

### 4.8 Gate2：视频检查

自动检查：

- 分段是否都有视频
- 视频状态是否成功
- 视频 URL 是否可访问
- 关键角色/场景是否覆盖
- 片段时长是否符合预期

数据落在：

- `gate_results`

### 4.9 结算

按项目、集、任务统计成本。

数据来源：

- `generation_tasks.credit_cost`
- `segments.credit_cost`
- `assets.credit_cost`

### 4.10 Gate3：发布前检查

自动检查：

- 本集剧本、台词、素材、视频是否齐全
- 是否存在失败任务
- 是否存在未处理 Gate blocker
- 是否已完成下载/交付确认

### 4.11 转场与合集

转场使用 Seedance 2.0 Fast `frames2video`。

合集阶段不在服务器端拼接大视频，也不负责长期云端存储。系统提供：

- 按顺序排列的视频段和转场列表。
- 每个素材的 CDN 下载 URL。
- 建议本地文件名。
- 可直接复制执行的 `ffmpeg concat` 本地命令。
- 可下载的 concat filelist 文本内容。

编导流程：

1. 在交付页下载本集或全项目视频素材到本地电脑磁盘。
2. 按系统给出的建议文件名保存。
3. 下载或复制系统生成的 `_合集列表.txt`。
4. 在本地运行系统生成的 ffmpeg 命令完成合集拼接。

示例：

```bash
ffmpeg -f concat -safe 0 -i _合集列表.txt -c copy 最终合集.mp4 -y
```

filelist 示例：

```text
file '第01集01段-俯瞰燃烧村庄.mp4'
file '第01集02段-手伸出灰烬睁眼.mp4'
file '转场-EP01到EP02-针叶林入竹林-4s.mp4'
file '第02集01段-舌鬼从树影探出.mp4'
```

## 5. 数据模型规划

当前已有模型：

- `UserProfile`
- `Project`
- `UserStyleMemory`
- `Episode`
- `Segment`
- `Character`
- `Scene`
- `Asset`
- `GateResult`
- `CharacterState`
- `GenerationTask`

需要调整或补齐：

### 5.1 UserProfile

新增：

```python
email: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
is_active: Mapped[bool] = mapped_column(Boolean, default=True)
```

### 5.2 Asset

用于 SeedDream 图片结果和人工上传参考图。

建议字段语义：

| 字段 | 说明 |
| --- | --- |
| `asset_type` | `character` / `scene` / `reference` / `three_view` |
| `ref_id` | 关联角色、场景或其他业务对象 |
| `file_url` | Volcengine CDN URL 或临时预览 URL |
| `file_path` | 服务器临时文件路径，仅上传参考图需要 |
| `status` | `pending` / `generating` / `succeeded` / `failed` |
| `submit_id` | Volcengine task id |
| `generation_prompt` | 图片提示词 |
| `candidate_group` | 同一批候选图分组 |
| `is_selected` | 编导是否选中 |

### 5.3 Segment

用于视频分镜状态。

建议状态：

- `pending`
- `queued`
- `generating`
- `succeeded`
- `failed`

`video_url` 存 Volcengine CDN URL。

### 5.4 GenerationTask

统一记录 SeedDream 和 Seedance 任务。

建议字段语义：

| 字段 | 说明 |
| --- | --- |
| `task_type` | `image_text2image` / `image_image2image` / `video_multimodal2video` / `video_frames2video` |
| `api_provider` | 固定为 `volcengine` |
| `api_task_id` | Volcengine task id |
| `status` | `queued` / `pending` / `generating` / `succeeded` / `failed` |
| `request_payload` | 提交给 Volcengine 的请求 |
| `response_data` | Volcengine 原始返回 |
| `credit_cost` | 成本 |
| `error_message` | 错误信息 |
| `created_by` | 触发任务的用户 |
| `completed_at` | 完成时间 |

## 6. 后端模块规划

目标结构：

```text
backend/
  app/
    auth.py
    config.py
    database.py
    models/
    schemas/
    routers/
      auth.py
      admin.py
      projects.py
      episodes.py
      segments.py
      assets.py
      gates.py
      tasks.py
    services/
      security.py
      users.py
      volcengine.py
      seedream.py
      seedance.py
      gates.py
      task_queue.py
      temp_files.py
    workers/
      video_poller.py
```

### 6.1 不使用 OSS

删除或不实现 OSS 模块。

原计划里的 `oss.py`、S3、TOS 长期对象存储不进入当前版本。

### 6.2 轮询方案（明确）

不使用 Celery。不使用 Redis broker。

分两种后台任务处理方式：

#### A. 一次性短任务：FastAPI BackgroundTasks

用例：

- 编导点“生成”后，后端立即调火山 API 拿 `task_id`。
- 后端把 `task_id`、请求 payload、初始状态写入 `segments` / `generation_tasks`。
- 后端返回 `202 Accepted`。

生命周期：

- 从 HTTP 请求接收到响应返回，几秒内完成。
- 这类任务不负责长期轮询，只负责提交任务和落库。

#### B. 长期后台轮询：独立 poller 进程

文件：

- `backend/poller.py`

内容：

- 使用 `asyncio` 定时循环。
- 每 15 秒扫一次数据库。
- 查出 `video_status IN ('queued', 'generating')` 的任务。
- Seedance 提交并发上限为 3；当 `submitting` 或 `generating` 的视频任务数量达到 3 时，新视频任务保持 `queued`。
- 批量调用火山 `query_result`。
- `succeeded`：更新 `segments.video_url` 和 `segments.video_status='succeeded'`，同步更新 `generation_tasks`。
- `failed`：记录 `error_message`，并把状态更新为 `failed`。

部署：

- 作为独立进程启动，不和 FastAPI 共进程。
- `docker-compose` 里是独立 service：

```yaml
services:
  backend:    # gunicorn FastAPI 多 worker
  poller:     # python poller.py 单进程
  postgres:
```

#### 技术决策记录

- 不用 Celery：任务种类只有一种（轮询火山），Celery 是杀鸡用牛刀。
- 拆 poller 进程：避免 FastAPI 多 worker 时定时循环重复跑。
- 不用 Redis：MVP 阶段没有缓存、队列、pub/sub 需求。

## 7. API 规划

### 7.1 Auth

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `POST` | `/auth/login` | 邮箱和密码登录，返回 JWT |
| `POST` | `/auth/logout` | 前端清除 token，后端可选记录失效 token |
| `GET` | `/auth/me` | 返回当前登录用户 |
| `POST` | `/api/admin/users` | admin 创建员工账号 |
| `PATCH` | `/api/admin/users/{id}` | admin 禁用/启用账号或重置密码 |

### 7.2 Projects

当前已实现基础 CRUD，后续补齐项目规划字段编辑。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/projects` | 项目列表 |
| `POST` | `/api/projects` | 创建项目 |
| `GET` | `/api/projects/{id}` | 项目详情 |
| `PATCH` | `/api/projects/{id}` | 更新项目 |
| `DELETE` | `/api/projects/{id}` | 删除项目 |

### 7.3 Episodes

当前已实现基础 CRUD，后续补齐剧本、台词、Gate 流程。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/episodes/by-project/{project_id}` | 项目下集数列表 |
| `POST` | `/api/episodes` | 创建集数 |
| `GET` | `/api/episodes/{id}` | 集数详情 |
| `PATCH` | `/api/episodes/{id}` | 更新集数 |
| `POST` | `/api/episodes/{id}/approve-script` | 确认剧本/台词审核卡点 |
| `POST` | `/api/episodes/{id}/revoke-script-approval` | 撤回剧本/台词审核 |
| `POST` | `/api/episodes/{id}/regenerate-script` | 重新生成剧本或台词，保留历史版本 |

### 7.4 Assets

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `POST` | `/api/assets/generate-image` | 调 SeedDream 生成角色/场景图 |
| `POST` | `/api/assets/image2image` | 上传参考图并调 SeedDream image2image |
| `GET` | `/api/assets/by-project/{project_id}` | 项目素材列表 |
| `PATCH` | `/api/assets/{id}/select` | 选择候选素材 |
| `POST` | `/api/assets/{id}/revoke-selection` | 撤回素材选择 |
| `POST` | `/api/assets/{id}/regenerate` | 重新生成素材候选，保留历史版本 |
| `GET` | `/api/assets/{id}/download` | 返回可下载 URL |

### 7.5 Segments / Videos

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `POST` | `/api/segments/{id}/prompt` | 生成或更新视频提示词 |
| `POST` | `/api/segments/{id}/generate-video` | 提交 Seedance multimodal2video |
| `POST` | `/api/segments/{id}/regenerate-video` | 重新生成视频，保留历史版本 |
| `POST` | `/api/segments/{id}/generate-transition` | 提交 Seedance frames2video |
| `GET` | `/api/segments/{id}` | 查询分段和视频状态 |

### 7.6 Gates

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `POST` | `/api/gates/episode/{episode_id}/gate0` | 剧本/台词检查 |
| `POST` | `/api/gates/episode/{episode_id}/gate1` | 素材检查 |
| `POST` | `/api/gates/episode/{episode_id}/gate2` | 视频检查 |
| `POST` | `/api/gates/episode/{episode_id}/gate3` | 发布前检查 |
| `GET` | `/api/gates/episode/{episode_id}` | 查看 Gate 结果 |

### 7.7 Tasks

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/tasks/{id}` | 查询任务状态 |
| `POST` | `/api/tasks/poll` | 后端触发一次 query_result 轮询 |
| `GET` | `/api/admin/tasks` | admin 查看全局任务 |

### 7.8 Delivery

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/delivery/episode/{episode_id}/manifest` | 返回本集下载清单、建议文件名、ffmpeg filelist |
| `GET` | `/api/delivery/project/{project_id}/manifest` | 返回全项目下载清单、建议文件名、ffmpeg filelist |
| `GET` | `/api/delivery/episode/{episode_id}/ffmpeg-command` | 返回本集本地拼接命令 |
| `GET` | `/api/delivery/project/{project_id}/ffmpeg-command` | 返回全项目本地拼接命令 |

## 8. 前端页面规划

### 8.1 已有页面

- `/login`
- `/projects`
- `/projects/{projectId}`

### 8.2 待补页面

| 页面 | 说明 |
| --- | --- |
| `/projects/new` | 创建项目 |
| `/projects/{projectId}/bible` | 项目设定、风格规则、角色和场景 |
| `/projects/{projectId}/episodes/{episodeId}/review` | 剧本台词审核页，覆盖卡点1和卡点2 |
| `/projects/{projectId}/episodes/{episodeId}/assets` | 角色图 4 选 1，卡点3 |
| `/projects/{projectId}/episodes/{episodeId}/videos` | 视频生成状态页，只展示生成/排队/失败状态，不是审核卡点 |
| `/projects/{projectId}/episodes/{episodeId}/gates` | Gate 检查详情页，只用于查看详情，不是必经路径 |
| `/projects/{projectId}/episodes/{episodeId}/delivery` | 下载与交付 |
| `/admin/users` | 用户管理 |
| `/admin/tasks` | 任务监控 |

## 9. 当前代码状态

已完成：

- FastAPI 项目骨架
- SQLAlchemy async 数据库骨架
- Alembic 环境文件
- 项目 CRUD
- 集数 CRUD
- 项目/集数 owner 隔离逻辑
- Next.js 项目骨架
- 自建登录页骨架已开始改造，公开注册入口需要保持删除状态
- dashboard layout
- 项目列表页
- 项目详情页
- API client 初版

未完成：

- 自建 JWT 登录与校验
- admin 创建员工账号接口
- 持续确认 `/register` 页面与公开注册入口保持删除状态
- admin 用户管理
- SeedDream API 封装
- Seedance 2.0 Fast API 封装
- `query_result` 轮询
- Seedance 并发限制队列
- 图片/视频素材页面
- Gate 自动检查
- 下载交付流程
- Alembic migration 版本文件
- 测试

## 10. 原 Skill 到 Web SaaS 的迁移映射

迁移原则：业务逻辑不变，执行载体变化。

原 `anime-video-production` skill 中的导演视角、真相文件、三层规则栈、集数门禁、多 Agent 流水线、命名规范、15 秒分段、4 秒转场、提示词三段式结构全部保留。

已克隆并核对原仓库：

- 本地核对路径：`C:\Users\DELL\Desktop\anime-video-production-upstream`
- GitHub 来源：`https://github.com/Egber1t/anime-video-production.git`
- 原仓库核心文件只有 `SKILL.md`、`README.md`、`auto_submit.py`。
- `auto_submit.py` 实际实现了命名、素材顺序解析、SeedDream/Seedance CLI 调用、Gate2 提示词正则检查、Gate3 时间线检查、轮询下载和 ffmpeg concat。
- Gate0、Gate1 的完整业务规则主要写在 `SKILL.md` 中，迁移时应按文档规则落成后端检查逻辑。
- 原脚本中的 `asset_truth.json` 更接近素材生成状态记录；Web SaaS 中对应 `assets` + `generation_tasks`。

变化只发生在执行层：

- `dreamina` CLI 调用改成 Volcengine API 调用。
- 本地 markdown/json 真相文件改成数据库表与 JSONB 字段。
- 本地目录状态改成 Web UI 状态。
- 本地 `auto_submit.py` 命令改成后端 service/router/worker。
- 本地输出文件改成 Volcengine CDN URL 预览和下载。
- 编导最终仍下载到本地电脑磁盘保存，不做云端长期对象存储。

### 10.1 真相文件迁移

| 原 skill 文件 | Web SaaS 落点 | 说明 |
| --- | --- | --- |
| `series_bible.md` | `projects.series_bible` JSONB | 世界观、角色设定、章节结构、反派等级枚举 |
| `current_focus.md` | `projects.current_focus` JSONB | 当前章节重点、下一集方向、已完成集记录 |
| `book_rules.md` | `projects.book_rules` JSONB | 项目规则、角色锚点、场景色温、动作规则、台词规则 |
| `project.json` | `episodes` + `segments` + `assets` | 集数、段、角色/场景引用、素材映射 |
| `timeline_truth.json` | `episodes.start_time/start_scene/end_time/end_scene/same_scene_next/transition_desc` | 时间线连续性 |
| `asset_truth.json` | `assets` + `generation_tasks` | 图片/视频素材状态、task id、URL |
| `character_state.json` | `character_states` | 每集结尾角色伤势、位置、情绪、实力展示 |
| `gate_results/EPxx_gate.json` | `gate_results` | Gate0-Gate3 检查结果 |
| `提示词/剧本/EPxx_剧本.md` | `episodes.screenplay` + `episodes.screenplay_meta` | 剧本正文和 YAML frontmatter |
| `提示词/剧本/EPxx_台词表.md` | `episodes.dialogue_sheet` | 台词表、留白、重复词统计 |
| `提示词/视频/EPxx_段xx.txt` | `segments.video_prompt` | 单段视频提示词 |
| `任务记录/*_submit_ids.txt` | `generation_tasks` | API task id、状态、错误、原始响应 |

### 10.2 `auto_submit.py` 命令迁移

| 原命令 | Web SaaS 功能 | 后端建议落点 |
| --- | --- | --- |
| `init` | 创建项目模板 | `POST /api/projects` + 初始化 JSONB |
| `name` | 预览命名和参考图顺序 | `GET /api/episodes/{id}/asset-order` |
| `status` | 查看项目状态 | `GET /api/projects/{id}/status` |
| `images` | 生成角色/场景图 | `POST /api/assets/generate-image` |
| `threeway` | 生成三视图 | `POST /api/assets/image2image` |
| `videos` | 使用 Seedance 2.0 Fast 生成视频 | `POST /api/segments/{id}/generate-video` |
| `transitions` | 生成集间转场 | `POST /api/segments/{id}/generate-transition` |
| `assemble` | 合集拼接 | 后端生成有顺序的 ffmpeg concat 清单和本地执行命令，编导下载素材后本地运行 |
| `poll` | 轮询下载 | `workers/video_poller.py` + `GET /api/tasks/{id}` |
| `check-prompt` | Gate2 静态扫描 | `POST /api/gates/episode/{id}/gate2` |
| `check-timeline` | Gate3 时间线检查 | `POST /api/gates/episode/{id}/gate3` |

### 10.3 CLI 参数到 API 参数的迁移

| CLI 概念 | API 概念 | SaaS 处理方式 |
| --- | --- | --- |
| `--image` 顺序 | multimodal input 顺序 | 后端生成 `asset_order`，前端显示 `@参考图N` 对照表 |
| `@参考图1` | 图片输入索引 | 仍保留在提示词里，必须和 `asset_order` 一致 |
| `--duration=15` | segment duration | `segments.duration` 默认 15 |
| `--ratio=16:9` | video ratio | 项目/段级配置，默认 16:9 |
| `--model_version=seedance2.0fast` | Seedance 2.0 Fast | 当前 SaaS 默认视频模型 |
| `--poll` | 后端轮询 | 前端不直接轮询 Volcengine，只轮询本系统任务 |
| `submit_id` | `generation_tasks.api_task_id` | 所有外部 task id 统一进 DB |
| `download_dir` | 下载按钮 | 前端通过 CDN URL 下载到编导本地电脑 |

## 11. Gate 规则迁移

Gate 逻辑必须保留原 skill 的阻断/警告语义。能确定性检查的规则优先用代码实现，不依赖 LLM。

### 11.1 Gate0：剧本一致性 + 台词合理性

触发时机：剧本和台词表定稿后，进入视频提示词生成前。

阻断级检查：

- 反派等级校验：`screenplay_meta.villain_level` 必须在 `series_bible` 当前章节允许范围内。
- 角色状态连续校验：本集开场状态必须承接上一集 `character_states`。
- frontmatter 完整性：缺 `villain_level`、`villain_name`、`character_states` 任一字段则无效。
- 集内重复词：同一关键词超过 2 次。
- 集内重复句式：同一句式结构重复。
- 跨集重复：与前 2 集标志性台词或句式雷同。
- 声线冲突：同一个 3 秒时间段同时标注独白和台词。
- 场景脱离：角色独处时出现口型对白。
- 意图宣告：角色向观众解释意图，而不是对角色说话。

警告级检查：

- 上集伏笔未在本集解决或登记为后续伏笔。
- 弧线偏离当前章节核心命题。
- 本集反派弱于上集反派。
- 章节末集未设置下章衔接钩子。
- 连续 3 个以上 3 秒时间段都有语音，没有纯画面留白。
- 相邻两句台词信息零增量。
- 人设偏离。

### 11.2 Gate1：素材完整性

触发时机：提交视频任务前。

阻断级检查：

- 段所需角色图不存在。
- 段所需场景图不存在。
- 场景图包含人物风险未确认。
- 同地点不同时段复用了同一场景图。
- `@参考图N` 顺序与后端 `asset_order` 不一致。
- 未选择候选素材。

### 11.3 Gate2：提示词合规

触发时机：视频提示词提交 Seedance 前。

保留原 skill 的正则静态扫描，零 LLM 成本。

阻断级规则：

| 规则 | 检查 |
| --- | --- |
| R08 | 含“快速”“迅速”“飞速”“高速”等高速词，必须改为“慢动作”或“匀速缓慢” |
| R09 | 出现双角色但未写明“两人相距约 X 米，中间有明确空白距离” |
| R10 | 单段口型对白超过 6 字，旁白/独白不受此限制 |
| R11 | 含“手部特写”“手指细节” |
| R14 | 转场描述或拼接说明中含“溶解”“叠化” |

警告级规则：

| 规则 | 检查 |
| --- | --- |
| R15 | 时间段缺少动态元素 |
| R03 | `@参考图N` 数量与角色+场景输入不符 |

### 11.4 Gate3：时间线与交付检查

触发时机：单集视频生成后、交付前。

阻断级检查：

- 时间倒退：本集开场时间早于上集结尾时间。
- 上集结尾场景与本集开场场景关系未登记。
- 非同场景续集错误使用上集视频衔接。
- 本集存在失败任务。
- 本集存在未处理 Gate blocker。
- 必要视频 URL 缺失。

## 12. 提示词、命名与任务状态规范

### 12.1 分段与时长

保留原 skill 的单位：

- 每集由多个 segment 组成。
- 每段默认 15 秒。
- 转场默认 4 秒。
- 通常每集 4-6 段，约 60-90 秒。

### 12.2 命名规范

Web SaaS 不一定在服务器生成最终本地文件名，但必须保存建议文件名，供下载按钮使用。

| 类型 | 建议文件名 |
| --- | --- |
| 角色立绘 | `角色-[角色名]-[状态].png` |
| 角色三视图 | `角色-[角色名]-三视图.png` |
| 场景图 | `场景-[地点]-[时间段].png` |
| 视频正片 | `第[XX]集[XX]段-[段名].mp4` |
| 转场视频 | `转场-EP[XX]到EP[XX]-[场景描述]-4s.mp4` |

建议在 `assets.metadata`、`segments.metadata` 或新增字段中保存：

- `suggested_filename`
- `download_url`
- `cdn_expires_at`

### 12.3 提示词三段式结构

原结构保留：

```text
第一段：素材声明区
  @参考图1 作为角色形象
  @参考图2 参考场景背景，画面无任何人物

第二段：规则注入区
  通用护栏 + 风格规则 + 项目规则

第三段：时间轴叙事区
  0-3s：画面描述，镜头描述
  台词："≤6字"
  环境音效：...
```

后端生成提示词时必须同时保存：

- `asset_order`: `@参考图N` 到 asset 的映射。
- `rule_stack_snapshot`: 本次注入的规则快照。
- `prompt_text`: 最终提交给 Seedance 的完整提示词。
- `gate2_result`: 提交前检查结果。

### 12.4 任务状态机

统一状态：

```text
queued
  -> submitting
  -> generating
  -> succeeded

queued
  -> submitting
  -> failed
```

补充状态：

- `blocked_by_gate`
- `cancelled`
- `expired_url`

视频任务并发规则：

- 所有 `video_multimodal2video` 和 `video_frames2video` 共享同一个 Seedance 并发配额池。
- 同一时刻最多允许 3 个视频任务处于 `submitting` 或 `generating`。
- 当运行中视频任务少于 3 个时，worker 再从 `queued` 中按创建时间取任务补位。
- 多进程或多实例部署时，并发配额必须通过数据库原子更新或数据库锁实现，不能只依赖进程内内存锁。

错误分类保留原脚本经验：

| 错误关键词 | 处理 |
| --- | --- |
| `content policy` | 标记审核失败，要求修改提示词 |
| `credit` / `insufficient` | 标记额度不足 |
| `EOF` / `timeout` | 可重试 |
| `ExceedConcurrencyLimit` | 回到队列，延迟重试 |
| `upload phase, no file upload` | 视为并发/上传冲突，串行重试 |
| `querying` 长时间不结束 | 保持生成中，展示排队信息 |
| 空 `fail_reason` | 原样重试一次后转人工 |

## 13. 下一步执行顺序

1. 修复当前代码可运行性
   - 修复前端 lint 中的 `next/link` 问题。
   - 确认 `/register` 页面和公开注册入口保持删除状态，移除第三方认证环境变量对 build 的阻塞。
   - 修复后端 model import 问题。

2. 打通认证
   - 增加 `email`、`password_hash`、`is_active` 字段。
   - 实现 `/auth/login`、`/auth/me`。
   - 实现 FastAPI 自签 JWT 和校验依赖。
   - 实现初始 admin 账号生成脚本，输出一次性账号信息到本地 `.txt` 文件。
   - 实现 admin 创建/禁用员工账号。
   - 前端 API client 自动携带 JWT。

3. 落地 Volcengine 服务层
   - `services/volcengine.py`
   - `services/seedream.py`
   - `services/seedance.py`
   - `services/temp_files.py`
   - 生成后的三视图、人物素材图、场景素材图落到服务器对应素材目录。

4. 落地任务系统
   - `GenerationTask` 状态流转。
   - Seedance 并发限制为 3。
   - `query_result` 轮询。

5. 落地素材与视频工作台
   - 图片生成。
   - 参考图上传。
   - 视频提示词确认。
   - 视频生成。
   - 预览和下载。

6. 落地 Gate 检查
   - Gate0 到 Gate3。
   - blocker/warning 结果展示。

7. 补 admin 和监控
   - 用户管理。
   - 全局任务队列。
   - 成本统计。
