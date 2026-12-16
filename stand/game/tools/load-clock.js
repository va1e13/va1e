// Часы сервера для прогонов (tools/trials-100.js): подключается к server/index.js через --import.
// Date.now() = настоящее время + сдвиг; сдвиг присылает родитель по IPC ({ shift }), так прогон проходит
// неделю королев за несколько минут. Ещё отвечает на { mem: true } — сколько памяти занял сервер.
const real = Date.now.bind(Date);
let shift = Number(process.env.CLOCK_SHIFT || 0);
Date.now = () => real() + shift;
process.on('message', (m) => {
  if (m && m.shift !== undefined) { shift = Number(m.shift); process.send?.({ shift }); }
  if (m && m.mem) {
    if (m.gc && globalThis.gc) globalThis.gc(); // сборка мусора перед замером (сервер запущен с --expose-gc)
    const u = process.memoryUsage();
    process.send?.({ mem: u.rss, heap: u.heapUsed, ext: u.external + u.arrayBuffers });
  }
});
