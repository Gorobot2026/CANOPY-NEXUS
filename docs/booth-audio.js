// Physical events arrive newest first from Missions. Play them oldest first.
const boothSound = (() => {
  const toggle = document.getElementById('booth-sound');
  const tracks = ['SAW', 'BANG', 'FIRE', 'ANIMAL'];
  const seen = new Set();
  let ctx, buffers, active = false, baseline = false, nextTime = 0;
  function reset() {
    seen.clear();
    baseline = false;
  }
  toggle.onclick = async () => {
    toggle.disabled = true;
    try {
      if (active) {
        active = false;
        await ctx.close();
        ctx = null;
        nextTime = 0;
        toggle.textContent = 'เปิดเสียงประจำบูธ';
        return;
      }
      ctx ??= new AudioContext();
      await ctx.resume();
      if (!buffers) {
        buffers = await Promise.all(tracks.map(async (_, i) => {
          const path = 'audio/000' + (i + 1) + '.mp3';
          const response = await fetch(path);
          if (!response.ok) throw Error(path);
          return ctx.decodeAudioData(await response.arrayBuffer());
        }));
      }
      active = true;
      toggle.textContent = 'ปิดเสียงประจำบูธ';
    } catch (error) {
      document.getElementById('msg').textContent = 'เปิดเสียงไม่ได้ ตรวจไฟล์ใน docs/audio แล้วลองอีกครั้ง';
    } finally {
      toggle.disabled = false;
      toggle.setAttribute('aria-pressed', String(active));
    }
  };
  function accept(rows) {
    for (const row of rows.slice().reverse()) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      const index = tracks.indexOf(row.type);
      if (!baseline || row.source !== 'MODEL' || index < 0) continue;
      field.notify(row);
      if (!active) continue;
      const sound = ctx.createBufferSource();
      sound.buffer = buffers[index];
      sound.connect(ctx.destination);
      nextTime = Math.max(ctx.currentTime, nextTime);
      sound.start(nextTime);
      nextTime += sound.buffer.duration;
    }
    baseline = true;
  }
  return {accept, reset};
})();
