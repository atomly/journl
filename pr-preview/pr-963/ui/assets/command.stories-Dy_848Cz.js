import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-zKY7CwhN.js";import{s as a}from"./chunk-2VFCK2OC-CbYPBViT.js";import{a as o,i as s,n as c,o as l,r as u,t as d}from"./command-D339M5Gn.js";var f,p,m,h,g,_;function v(){return(v=e((()=>{n(),i(),l(),f=a(),t(),{expect:p}=__STORYBOOK_MODULE_TEST__,m=Array.from({length:24},(e,t)=>`Page ${t+1}`),h=r.meta({component:d,render:()=>(0,f.jsxs)(d,{className:`w-72 border`,label:`Search pages`,children:[(0,f.jsx)(u,{placeholder:`Search pages…`}),(0,f.jsx)(o,{label:`Pages`,children:(0,f.jsx)(c,{children:m.map(e=>(0,f.jsx)(s,{children:e},e))})})]}),title:`Command`}),g=h.story({play:async({canvas:e,userEvent:t})=>{let n=t=>e.getByRole(`option`,{name:t}),r={clientX:80,clientY:120};await t.click(e.getByRole(`combobox`)),await t.pointer({target:n(`Page 2`)}),await t.pointer({coords:r,target:n(`Page 3`)}),await p(n(`Page 3`)).toHaveAttribute(`aria-selected`,`true`),await t.keyboard(`{End}`),await t.pointer({coords:r,target:n(`Page 20`)}),await p(n(`Page 24`)).toHaveAttribute(`aria-selected`,`true`),await t.keyboard(`{ArrowUp}`),await p(n(`Page 23`)).toHaveAttribute(`aria-selected`,`true`)}}),_=[`LongList`],g.input.parameters={...g.input.parameters,docs:{...g.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    const row = (name: string) => canvas.getByRole("option", { name });
    const mouse = { clientX: 80, clientY: 120 };
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.pointer({ target: row("Page 2") });
    await userEvent.pointer({ coords: mouse, target: row("Page 3") });
    await expect(row("Page 3")).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{End}");
    // WebKit says that the mouse moved, at the same place, to another row.
    await userEvent.pointer({ coords: mouse, target: row("Page 20") });
    await expect(row("Page 24")).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowUp}");
    await expect(row("Page 23")).toHaveAttribute("aria-selected", "true");
  },
})`,...g.input.parameters?.docs?.source},description:{story:`The list scrolls under a mouse that rests. The keyboard goes on.`,...g.input.parameters?.docs?.description}}}})))()}v();export{g as LongList,_ as __namedExportsOrder};