import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-BaNIz2fb.js";import{n as r,t as i}from"./preview-1PeSqTyv.js";import{s as a}from"./chunk-242VQQM5-CCLELUHC.js";import{a as o,c as s,d as c,f as l,i as u,l as d,n as f,o as p,r as m,s as h,t as g,u as _}from"./alert-dialog-BF95OC35.js";function v({open:e,onStay:t,onSignOut:n}){return(0,y.jsx)(g,{open:e,onOpenChange:e=>!e&&t(),children:(0,y.jsxs)(u,{children:[(0,y.jsxs)(h,{children:[(0,y.jsx)(s,{className:`bg-destructive/10 text-destructive dark:bg-destructive/20`,children:(0,y.jsx)(c,{})}),(0,y.jsx)(d,{children:`Sign out and lose unsent edits?`}),(0,y.jsx)(o,{children:`Some edits have not been saved yet and are only on this device. Signing out deletes them. To keep them, stay signed in until they are saved.`})]}),(0,y.jsxs)(p,{children:[(0,y.jsx)(m,{children:`Stay signed in`}),(0,y.jsx)(f,{variant:`destructive`,onClick:n,children:`Sign out anyway`})]})]})})}var y;function b(){return(b=e((()=>{_(),l(),y=a()})))()}var x,S,C,w,T,E,D,O;function k(){return(k=e((()=>{n(),i(),b(),t(),{expect:x,fn:S,within:C}=__STORYBOOK_MODULE_TEST__,w=r.meta({args:{onSignOut:S(),onStay:S(),open:!0},component:v,parameters:{docs:{description:{component:`Asks before signing out deletes edits that only this device has.`}}},tags:[`ai-generated`]}),T=w.story({play:async({args:e,canvasElement:t,userEvent:n})=>{let r=C(t.ownerDocument.body);await n.click(await r.findByRole(`button`,{name:`Stay signed in`})),await x(e.onStay).toHaveBeenCalled(),await n.click(r.getByRole(`button`,{name:`Sign out anyway`})),await x(e.onSignOut).toHaveBeenCalledOnce()}}),E=T.extend({globals:{theme:`dark`}}),D=T.extend({globals:{viewport:{value:`mobile`}}}),O=[`UnsentEdits`,`DarkUnsentEdits`,`PhoneUnsentEdits`],T.input.parameters={...T.input.parameters,docs:{...T.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await page.findByRole("button", { name: "Stay signed in" }),
    );
    await expect(args.onStay).toHaveBeenCalled();
    await userEvent.click(
      page.getByRole("button", { name: "Sign out anyway" }),
    );
    await expect(args.onSignOut).toHaveBeenCalledOnce();
  },
})`,...T.input.parameters?.docs?.source}}},E.input.parameters={...E.input.parameters,docs:{...E.input.parameters?.docs,source:{originalSource:`UnsentEdits.extend({
  globals: { theme: "dark" },
})`,...E.input.parameters?.docs?.source}}},D.input.parameters={...D.input.parameters,docs:{...D.input.parameters?.docs,source:{originalSource:`UnsentEdits.extend({
  globals: { viewport: { value: "mobile" } },
})`,...D.input.parameters?.docs?.source}}}})))()}k();export{E as DarkUnsentEdits,D as PhoneUnsentEdits,T as UnsentEdits,O as __namedExportsOrder};