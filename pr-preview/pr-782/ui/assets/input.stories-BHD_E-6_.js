import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-BaNIz2fb.js";import{n as r,t as i}from"./preview-BjLRUmUo.js";import{s as a}from"./chunk-242VQQM5-CCLELUHC.js";import{n as o,t as s}from"./input-BZnvt16G.js";var c,l,u,d,f,p,m,h,g,_,v;function y(){return(y=e((()=>{n(),i(),o(),c=a(),t(),{expect:l}=__STORYBOOK_MODULE_TEST__,u=r.meta({args:{defaultValue:`Sam Rivera`,id:`review-input`},component:s,decorators:[e=>(0,c.jsxs)(`label`,{htmlFor:`review-input`,className:`review-label review-stack`,children:[`Name`,(0,c.jsx)(e,{})]})],parameters:{docs:{description:{component:`Canonical state: fields; keyboard treatment: focus-ring. Synthetic data only.`}}},tags:[`ai-generated`]}),d=u.story({play:async({canvas:e,userEvent:t})=>{let n=e.getByRole(`textbox`);await t.clear(n),await t.type(n,`Sam Example`),await l(n).toHaveValue(`Sam Example`)}}),f=u.story({args:{disabled:!0}}),p=u.story({args:{"aria-describedby":`input-error`,"aria-invalid":!0,defaultValue:`sam@`},render:e=>(0,c.jsxs)(c.Fragment,{children:[(0,c.jsx)(s,{...e}),(0,c.jsx)(`p`,{id:`input-error`,className:`text-destructive`,children:`Enter a complete email address.`})]})}),m=u.story({args:{readOnly:!0},play:async({canvas:e,userEvent:t})=>{let n=e.getByRole(`textbox`);await t.type(n,`changed`),await l(n).toHaveValue(`Sam Rivera`)}}),h=u.story({args:{defaultValue:`A useful idea with a long descriptive title that remains available when the field receives focus`}}),g=d.extend({globals:{theme:`dark`}}),_=p.extend({globals:{theme:`dark`}}),v=[`Editable`,`Disabled`,`Invalid`,`ReadOnly`,`LongContent`,`DarkEditable`,`DarkInvalid`],d.input.parameters={...d.input.parameters,docs:{...d.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByRole("textbox");
    await userEvent.clear(input);
    await userEvent.type(input, "Sam Example");
    await expect(input).toHaveValue("Sam Example");
  },
})`,...d.input.parameters?.docs?.source}}},f.input.parameters={...f.input.parameters,docs:{...f.input.parameters?.docs,source:{originalSource:`meta.story({ args: { disabled: true } })`,...f.input.parameters?.docs?.source}}},p.input.parameters={...p.input.parameters,docs:{...p.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    "aria-describedby": "input-error",
    "aria-invalid": true,
    defaultValue: "sam@",
  },
  render: (args) => (
    <>
      <Input {...args} />
      <p id="input-error" className="text-destructive">
        Enter a complete email address.
      </p>
    </>
  ),
})`,...p.input.parameters?.docs?.source}}},m.input.parameters={...m.input.parameters,docs:{...m.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { readOnly: true },
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByRole("textbox");
    await userEvent.type(input, "changed");
    await expect(input).toHaveValue("Sam Rivera");
  },
})`,...m.input.parameters?.docs?.source}}},h.input.parameters={...h.input.parameters,docs:{...h.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    defaultValue:
      "A useful idea with a long descriptive title that remains available when the field receives focus",
  },
})`,...h.input.parameters?.docs?.source}}},g.input.parameters={...g.input.parameters,docs:{...g.input.parameters?.docs,source:{originalSource:`Editable.extend({ globals: { theme: "dark" } })`,...g.input.parameters?.docs?.source}}},_.input.parameters={..._.input.parameters,docs:{..._.input.parameters?.docs,source:{originalSource:`Invalid.extend({ globals: { theme: "dark" } })`,..._.input.parameters?.docs?.source}}}})))()}y();export{g as DarkEditable,_ as DarkInvalid,f as Disabled,d as Editable,p as Invalid,h as LongContent,m as ReadOnly,v as __namedExportsOrder};