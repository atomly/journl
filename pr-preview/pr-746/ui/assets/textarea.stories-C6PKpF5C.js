import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-BaNIz2fb.js";import{n as r,t as i}from"./preview-BjLRUmUo.js";import{s as a}from"./chunk-242VQQM5-CCLELUHC.js";import{n as o,t as s}from"./textarea-ecLVfspj.js";var c,l,u,d,f,p,m,h,g,_;function v(){return(v=e((()=>{n(),i(),o(),c=a(),t(),{expect:l}=__STORYBOOK_MODULE_TEST__,u=r.meta({args:{defaultValue:`Keep useful ideas together.`,id:`review-textarea`},component:s,decorators:[e=>(0,c.jsxs)(`label`,{htmlFor:`review-textarea`,className:`review-label review-stack`,children:[`Notes`,(0,c.jsx)(e,{})]})],parameters:{docs:{description:{component:`Canonical state: fields. Authored copy wraps; read-only retains selection and copying.`}}},tags:[`ai-generated`]}),d=u.story({play:async({canvas:e,userEvent:t})=>{let n=e.getByRole(`textbox`);await t.clear(n),await t.type(n,`An idea worth keeping.`),await l(n).toHaveValue(`An idea worth keeping.`)}}),f=u.story({args:{disabled:!0}}),p=u.story({args:{"aria-describedby":`notes-error`,"aria-invalid":!0},render:e=>(0,c.jsxs)(c.Fragment,{children:[(0,c.jsx)(s,{...e}),(0,c.jsx)(`p`,{id:`notes-error`,className:`text-destructive`,children:`Describe the idea before saving.`})]})}),m=u.story({args:{readOnly:!0}}),h=u.story({args:{defaultValue:Array(8).fill(`A project, a recipe, a reference. Keep the original details close to the idea.`).join(`
`)}}),g=d.extend({globals:{theme:`dark`}}),_=[`Editable`,`Disabled`,`Invalid`,`ReadOnly`,`LongContent`,`DarkEditable`],d.input.parameters={...d.input.parameters,docs:{...d.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByRole("textbox");
    await userEvent.clear(input);
    await userEvent.type(input, "An idea worth keeping.");
    await expect(input).toHaveValue("An idea worth keeping.");
  },
})`,...d.input.parameters?.docs?.source}}},f.input.parameters={...f.input.parameters,docs:{...f.input.parameters?.docs,source:{originalSource:`meta.story({ args: { disabled: true } })`,...f.input.parameters?.docs?.source}}},p.input.parameters={...p.input.parameters,docs:{...p.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { "aria-describedby": "notes-error", "aria-invalid": true },
  render: (args) => (
    <>
      <Textarea {...args} />
      <p id="notes-error" className="text-destructive">
        Describe the idea before saving.
      </p>
    </>
  ),
})`,...p.input.parameters?.docs?.source}}},m.input.parameters={...m.input.parameters,docs:{...m.input.parameters?.docs,source:{originalSource:`meta.story({ args: { readOnly: true } })`,...m.input.parameters?.docs?.source}}},h.input.parameters={...h.input.parameters,docs:{...h.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    defaultValue: Array(8)
      .fill(
        "A project, a recipe, a reference. Keep the original details close to the idea.",
      )
      .join("\\n"),
  },
})`,...h.input.parameters?.docs?.source}}},g.input.parameters={...g.input.parameters,docs:{...g.input.parameters?.docs,source:{originalSource:`Editable.extend({ globals: { theme: "dark" } })`,...g.input.parameters?.docs?.source}}}})))()}v();export{g as DarkEditable,f as Disabled,d as Editable,p as Invalid,h as LongContent,m as ReadOnly,_ as __namedExportsOrder};