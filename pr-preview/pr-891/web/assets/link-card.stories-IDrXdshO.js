import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-BaNIz2fb.js";import{n as r,t as i}from"./preview-qeO1hJg_.js";import{s as a}from"./chunk-242VQQM5-CCLELUHC.js";import{n as o,r as s}from"./document-toolbar-BmlmfWBd.js";import{a as c,i as l,n as u,o as d,r as f,s as p}from"./reference-CKGD-xuu.js";import"./document-editor-CE4hUDqG.js";import{n as m,t as h}from"./definition-CPuXqGlf.js";function g({phone:e=!1}){let{editor:t}=f({definition:m,initialBlocks:[{content:[{styles:{},text:`Order from `,type:`text`},{content:[{styles:{},text:`the seed list`,type:`text`}],href:C,type:`link`},{styles:{},text:` before the shop closes.`,type:`text`}],id:`sentence`,type:`paragraph`},{content:``,id:`end`,type:`paragraph`}]});return(0,v.jsxs)(d,{editor:t,className:`journl-document-editor`,children:[t&&(0,v.jsx)(o,{editor:t,insertReference:()=>{},mode:e?`inline`:`floating`,visibility:e?`always`:`selection`}),(0,v.jsx)(l,{editor:t,className:`better-editor-tiptap-host`})]})}async function _(e){e.closest(`[contenteditable]`)?.focus();let t=new Promise(e=>document.addEventListener(`selectionchange`,e,{once:!0}));getSelection()?.collapse(e.firstChild,5),await t,e.click()}var v,y,b,x,S,C,w,T,E,D,O,k,A,j,M,N,P,F;function I(){return(I=e((()=>{n(),c(),p(),u(),h(),i(),s(),v=a(),t(),{expect:y,screen:b,waitFor:x,within:S}=__STORYBOOK_MODULE_TEST__,C=`https://example.com/garden/spring/seed-list-for-the-balcony-and-the-roof`,w=r.meta({component:g,parameters:{a11y:{context:{exclude:[`[data-base-ui-focus-guard]`]}}}}),T={globals:{theme:`dark`}},E=async()=>S(await b.findByRole(`dialog`)),D=w.story({play:async({canvas:e,userEvent:t})=>{await _(await e.findByRole(`link`));let n=await E();await y(n.getByRole(`link`)).toHaveAttribute(`href`,C),await y(b.queryByRole(`toolbar`)).toBeNull(),await x(()=>y(b.getByRole(`dialog`)).toBeVisible())}}),O=D.extend(T),k=w.story({play:async({canvas:e,userEvent:t})=>{await _(await e.findByRole(`link`)),await t.click((await E()).getByRole(`button`,{name:`Edit`}));let n=await b.findByLabelText(`Link text`);await t.clear(n),await t.type(n,`our seed list`),await y(e.getByRole(`link`)).toHaveTextContent(`our seed list`)}}),A=k.extend(T),j=w.story({play:async({canvas:e,userEvent:t})=>{await _(await e.findByRole(`link`)),await t.click((await E()).getByRole(`button`,{name:`Edit`}));let n=await b.findByLabelText(`Link URL`);await t.clear(n),await t.type(n,`example`),await y(b.queryByRole(`alert`)).toBeNull(),await t.click(b.getByLabelText(`Link text`)),await y(await b.findByRole(`alert`)).toBeVisible(),await y(n).toBeInvalid(),await y(e.getByRole(`link`)).toHaveAttribute(`href`,C)}}),M=j.extend(T),N=w.story({args:{phone:!0},globals:{viewport:{value:`mobile`}},play:async({canvas:e,userEvent:t})=>{await _(await e.findByRole(`link`));let n=await e.findByRole(`button`,{name:`Edit link`});await y(e.getAllByRole(`button`)[0]).toBe(n),await y(b.queryByRole(`dialog`)).toBeNull()}}),P=N.extend(T),F=[`Card`,`CardDark`,`Form`,`FormDark`,`FormWithMessage`,`FormWithMessageDark`,`OnPhone`,`OnPhoneDark`],D.input.parameters={...D.input.parameters,docs:{...D.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    await clickLink(await canvas.findByRole("link"));
    const card = await openPopup();
    await expect(card.getByRole("link")).toHaveAttribute("href", ADDRESS);
    await expect(screen.queryByRole("toolbar")).toBeNull();
    await waitFor(() => expect(screen.getByRole("dialog")).toBeVisible());
  },
})`,...D.input.parameters?.docs?.source},description:{story:`A click on a link, on a computer.`,...D.input.parameters?.docs?.description}}},O.input.parameters={...O.input.parameters,docs:{...O.input.parameters?.docs,source:{originalSource:`Card.extend(dark)`,...O.input.parameters?.docs?.source}}},k.input.parameters={...k.input.parameters,docs:{...k.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    await clickLink(await canvas.findByRole("link"));
    await userEvent.click(
      (await openPopup()).getByRole("button", { name: "Edit" }),
    );
    const text = await screen.findByLabelText("Link text");
    await userEvent.clear(text);
    await userEvent.type(text, "our seed list");
    await expect(canvas.getByRole("link")).toHaveTextContent("our seed list");
  },
})`,...k.input.parameters?.docs?.source},description:{story:`“Edit” in the card. What is typed here is in the text at once.`,...k.input.parameters?.docs?.description}}},A.input.parameters={...A.input.parameters,docs:{...A.input.parameters?.docs,source:{originalSource:`Form.extend(dark)`,...A.input.parameters?.docs?.source}}},j.input.parameters={...j.input.parameters,docs:{...j.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    await clickLink(await canvas.findByRole("link"));
    await userEvent.click(
      (await openPopup()).getByRole("button", { name: "Edit" }),
    );
    const address = await screen.findByLabelText("Link URL");
    await userEvent.clear(address);
    await userEvent.type(address, "example");
    await expect(screen.queryByRole("alert")).toBeNull();
    await userEvent.click(screen.getByLabelText("Link text"));
    await expect(await screen.findByRole("alert")).toBeVisible();
    await expect(address).toBeInvalid();
    await expect(canvas.getByRole("link")).toHaveAttribute("href", ADDRESS);
  },
})`,...j.input.parameters?.docs?.source},description:{story:`An address that a link can't have. The link keeps the one it had.`,...j.input.parameters?.docs?.description}}},M.input.parameters={...M.input.parameters,docs:{...M.input.parameters?.docs,source:{originalSource:`FormWithMessage.extend(dark)`,...M.input.parameters?.docs?.source}}},N.input.parameters={...N.input.parameters,docs:{...N.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { phone: true },
  globals: { viewport: { value: "mobile" } },
  play: async ({ canvas, userEvent }) => {
    await clickLink(await canvas.findByRole("link"));
    const edit = await canvas.findByRole("button", { name: "Edit link" });
    await expect(canvas.getAllByRole("button")[0]).toBe(edit);
    await expect(screen.queryByRole("dialog")).toBeNull();
  },
})`,...N.input.parameters?.docs?.source},description:{story:`A phone has the actions of a link first in its toolbar.`,...N.input.parameters?.docs?.description}}},P.input.parameters={...P.input.parameters,docs:{...P.input.parameters?.docs,source:{originalSource:`OnPhone.extend(dark)`,...P.input.parameters?.docs?.source}}}})))()}I();export{D as Card,O as CardDark,k as Form,A as FormDark,j as FormWithMessage,M as FormWithMessageDark,N as OnPhone,P as OnPhoneDark,F as __namedExportsOrder};