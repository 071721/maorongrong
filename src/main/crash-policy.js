/* 毛茸茸 v0.5.1 · 崩溃分级（外部审查第二批第 4 条）
   原来的兜底 handler 一律「记日志继续跑」：单次可恢复的偶发异常确实该这样，
   但如果主进程已经在反复崩、或者遇到「内存耗尽 / 磁盘满 / 栈溢出」这类
   继续跑只会把状态写坏的错误，装作没事反而是隐患。
   这里把判定抽成纯函数，主进程按结果决定「继续 / 重启一次 / 退出」。 */

const FATAL_CODES = new Set([
  'ENOMEM',                 // 内存耗尽
  'ENOSPC',                 // 磁盘满（接下来任何写盘都会失败）
  'EIO',                    // 设备 I/O 错误
  'ERR_MEMORY_ALLOCATION_FAILED'
]);

const WINDOW_MS = 10 * 60 * 1000;   // 10 分钟窗口
const LIMIT = 5;                    // 窗口内第 5 次就算「反复崩」

function isFatalError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  if (FATAL_CODES.has(code)) return true;
  // 递归爆栈 / 正则雪崩：进程状态不可信
  if (err.name === 'RangeError' && /call stack|stack size/i.test(String(err.message || ''))) return true;
  return false;
}

// 返回 { level: 'recoverable' | 'repeat' | 'fatal', stamps }
// stamps 由调用方保存，用于跨次累计。
function classify(err, stamps, now) {
  const t = Number(now) || Date.now();
  const kept = (Array.isArray(stamps) ? stamps : []).filter((s) => t - Number(s) < WINDOW_MS);
  kept.push(t);
  if (isFatalError(err)) return { level: 'fatal', stamps: kept };
  if (kept.length >= LIMIT) return { level: 'repeat', stamps: kept };
  return { level: 'recoverable', stamps: kept };
}

module.exports = { classify, isFatalError, WINDOW_MS, LIMIT, FATAL_CODES };
