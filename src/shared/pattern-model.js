'use strict';
/* v0.4.2 纹理模型：pattern = 底色方案（solid / calico / point / mainecoon），
   marks = 叠加花纹（paws 白爪 / tabby 虎斑 / chest 白胸），可多选。
   老版本的单值 pattern（paws / bicolor / tabby / tabbyWhite）在这里折算，
   保证老配置升级后外观不变。UMD：主进程 require，设置页与渲染层可直接用。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRPatterns = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const BACKGROUNDS = ['solid', 'calico', 'point', 'mainecoon'];
  const MARKS = ['paws', 'tabby', 'chest'];

  // 旧值 → 新模型
  const LEGACY = {
    paws: { pattern: 'solid', marks: ['paws'] },
    tabby: { pattern: 'solid', marks: ['tabby'] },
    bicolor: { pattern: 'solid', marks: ['paws', 'chest'] },
    tabbyWhite: { pattern: 'solid', marks: ['tabby', 'paws', 'chest'] },
  };

  function cleanMarks(list) {
    const out = [];
    (Array.isArray(list) ? list : []).forEach((m) => {
      if (MARKS.indexOf(m) >= 0 && out.indexOf(m) < 0) out.push(m);
    });
    return out.slice(0, MARKS.length);
  }

  function normalize(pattern, marks) {
    let p = typeof pattern === 'string' ? pattern : 'solid';
    let m = cleanMarks(marks);
    if (LEGACY[p]) {
      if (!m.length) m = LEGACY[p].marks.slice();
      p = LEGACY[p].pattern;
    }
    // 缅因猫造型固定（白爪/白胸/虎斑都在造型里），叠加层清空
    if (p === 'mainecoon') m = [];
    // 三花 / 重点色是整体配色，与虎斑条纹不叠加
    if ((p === 'calico' || p === 'point') && m.indexOf('tabby') >= 0) {
      m = m.filter((x) => x !== 'tabby');
    }
    if (BACKGROUNDS.indexOf(p) < 0) p = 'solid';
    return { pattern: p, marks: m };
  }

  function has(marks, mark) {
    return cleanMarks(marks).indexOf(mark) >= 0;
  }

  return { BACKGROUNDS, MARKS, LEGACY, normalize, cleanMarks, has };
});
