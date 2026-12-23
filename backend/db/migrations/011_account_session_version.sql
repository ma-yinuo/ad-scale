-- 停用后即使立即重新启用，停用前的会话也不能继续使用。
ALTER TABLE account ADD COLUMN session_version BIGINT NOT NULL DEFAULT 0;
