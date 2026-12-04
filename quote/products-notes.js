/* ==========================================================================
   products-notes.js —— 人工标注层（不是源库数据）

   为什么单独一个文件：
     products-sync.js 是「源库原样搬运」，改它会让 tools/source-diff.js
     每次都报一条「文案差异」，时间一长真更新反而被噪音盖住。
     所以源库里没记、但业务上已确认的属性，统一写在本文这里做叠加。

   本文只做两件事：给产品补标注字段、给条款行补事实描述。
   不动费率、不推算法、不改已有数字。

   本批（2026-12-04 补）：
     复星联合超越保无忧版长期住院医疗保险 fx_cyb_wy
     依据：IMA 知识库「罗其的经纪人生」「用AI-搞钱」里的官方长图、培训材料、
           投保须知书（备案文号 复星联合健康保险发〔2025〕332号，
           条款编号 复星联合健康保险〔2025〕医疗保险042号）：
             ·「不限健康状况，无需健康告知」「带病可投，无需体检」
             ·「18–70 周岁，不限职业均可投保」
             · 常见既往症（结节、高血压、慢性糜烂性胃炎、轻中度脂肪肝）可保可赔
             · 七大类重大既往症可保可赔，限额 5000 元
     结论：该产品属免健康告知产品，此前只带「保证续保」标签，
           漏在「免健康告知」筛选之外，此处补上。
   ========================================================================== */
(function () {
  var M = window.MASTER;
  if (!M || !Array.isArray(M.products)) return;

  var NOTES = {
    fx_cyb_wy: {
      /* 卡片副标题：产品库里 pos 用来一句话说清产品定位 */
      pos: '免健告长期医疗 · 10年保证续保 · 两档免赔及分段赔付',
      /* 方案标签，会出现在方案名后缀与卡片标签上 */
      planAttrs: ['免健告'],
      /* 投保规则行：对比表里客户最关心的一格（要不要健康告知、多大能买） */
      ruleText: '18–70周岁 · 免健康告知 · 不限职业'
    }
  };

  M.products.forEach(function (p) {
    var n = NOTES[p.key];
    if (!n) return;

    if (n.pos) p.pos = n.pos;

    (p.plans || []).forEach(function (v) {
      if (!Array.isArray(v.attrs)) v.attrs = [];
      (n.planAttrs || []).forEach(function (a) {
        if (v.attrs.indexOf(a) < 0) v.attrs.push(a);
      });

      if (!n.ruleText) return;
      (v.rows || []).forEach(function (r) {
        if (r.row !== '投保规则') return;
        r.l1 = n.ruleText;
        r.s = n.ruleText;
        r.c = n.ruleText;
      });
    });
  });
})();
