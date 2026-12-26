import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-BaNIz2fb.js";import{n as r,t as i}from"./preview-DYNW9JTM.js";import{s as a}from"./chunk-242VQQM5-CCLELUHC.js";import{n as o,r as s,t as c}from"./button-dAESMlfJ.js";var l,u,d,f,p,m,h,g,_,v,y,b,x,S,C,w,T;function E(){return(E=e((()=>{n(),i(),s(),l=a(),t(),{expect:u,fn:d}=__STORYBOOK_MODULE_TEST__,f=r.meta({args:{children:`Save`,onClick:d()},component:c,parameters:{docs:{description:{component:`Button variants, sizes and states, including keyboard focus and forced colors.`}}},tags:[`ai-generated`]}),p=f.story({play:async({canvas:e,userEvent:t,args:n})=>{await t.click(e.getByRole(`button`,{name:`Save`})),await u(n.onClick).toHaveBeenCalledOnce()}}),m=f.story({render:()=>(0,l.jsx)(`div`,{className:`review-row`,children:[`default`,`outline`,`secondary`,`ghost`,`background`,`link`,`selected`,`assistant`,`destructive`].map(e=>(0,l.jsx)(c,{variant:e,"aria-pressed":e===`selected`||void 0,children:e},e))})}),h=f.story({render:()=>(0,l.jsx)(`div`,{className:`review-row`,children:[`xs`,`sm`,`default`,`lg`,`icon-xs`,`icon-sm`,`icon`,`icon-lg`].map(e=>(0,l.jsx)(c,{size:e,"aria-label":e,children:e.startsWith(`icon`)?`+`:e},e))})}),g=f.story({args:{disabled:!0},play:async({canvas:e})=>{await u(e.getByRole(`button`)).toBeDisabled()}}),_=f.story({args:{"aria-busy":!0,children:`Saving…`,disabled:!0}}),v=f.story({play:async({canvas:e,userEvent:t})=>{await t.tab(),await u(e.getByRole(`button`)).toHaveFocus()}}),y=f.story({play:async({canvas:e,userEvent:t})=>{await t.hover(e.getByRole(`button`)),await u(e.getByRole(`button`)).toHaveTextContent(`Save`)}}),b=f.story({play:async({canvas:e})=>{await u(e.getByRole(`link`)).toHaveAttribute(`href`,`#reference`)},render:()=>(0,l.jsx)(`a`,{href:`#reference`,className:o({variant:`link`}),children:`Open reference`})}),x=f.story({args:{nativeButton:!1,render:(0,l.jsx)(`span`,{})},play:async({canvas:e,userEvent:t,args:n})=>{e.getByRole(`button`).focus(),await t.keyboard(`{Enter}`),await u(n.onClick).toHaveBeenCalledOnce()}}),S=f.story({play:async({canvas:e})=>{await u(getComputedStyle(e.getByRole(`button`)).backgroundColor).toBe(`rgb(160, 229, 205)`),await u(getComputedStyle(e.getByRole(`button`)).height).toBe(`44px`)}}),C=f.story({args:{"aria-pressed":!0,children:`selected`,variant:`selected`},play:async({canvas:e})=>{let t=document.createElement(`span`);t.style.cssText=`background:Highlight;color:HighlightText`,document.body.append(t);let n=getComputedStyle(t),r=getComputedStyle(e.getByRole(`button`));try{await u(r.backgroundColor).toBe(n.backgroundColor),await u(r.color).toBe(n.color)}finally{t.remove()}},tags:[`forced-colors`]}),w=m.extend({globals:{theme:`dark`}}),T=[`Primary`,`Variants`,`Sizes`,`Disabled`,`Pending`,`KeyboardFocus`,`Hover`,`NativeLink`,`NonNativeButton`,`CssCheck`,`ForcedColorsSelected`,`DarkVariants`],p.input.parameters={...p.input.parameters,docs:{...p.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
})`,...p.input.parameters?.docs?.source}}},m.input.parameters={...m.input.parameters,docs:{...m.input.parameters?.docs,source:{originalSource:`meta.story({
  render: () => (
    <div className="review-row">
      {(
        [
          "default",
          "outline",
          "secondary",
          "ghost",
          "background",
          "link",
          "selected",
          "assistant",
          "destructive",
        ] as const
      ).map((variant) => (
        <Button
          key={variant}
          variant={variant}
          aria-pressed={variant === "selected" ? true : undefined}
        >
          {variant}
        </Button>
      ))}
    </div>
  ),
})`,...m.input.parameters?.docs?.source}}},h.input.parameters={...h.input.parameters,docs:{...h.input.parameters?.docs,source:{originalSource:`meta.story({
  render: () => (
    <div className="review-row">
      {(
        [
          "xs",
          "sm",
          "default",
          "lg",
          "icon-xs",
          "icon-sm",
          "icon",
          "icon-lg",
        ] as const
      ).map((size) => (
        <Button key={size} size={size} aria-label={size}>
          {size.startsWith("icon") ? "+" : size}
        </Button>
      ))}
    </div>
  ),
})`,...h.input.parameters?.docs?.source}}},g.input.parameters={...g.input.parameters,docs:{...g.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button")).toBeDisabled();
  },
})`,...g.input.parameters?.docs?.source}}},_.input.parameters={..._.input.parameters,docs:{..._.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { "aria-busy": true, children: "Saving…", disabled: true },
})`,..._.input.parameters?.docs?.source}}},v.input.parameters={...v.input.parameters,docs:{...v.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab();
    await expect(canvas.getByRole("button")).toHaveFocus();
  },
})`,...v.input.parameters?.docs?.source}}},y.input.parameters={...y.input.parameters,docs:{...y.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.hover(canvas.getByRole("button"));
    await expect(canvas.getByRole("button")).toHaveTextContent("Save");
  },
})`,...y.input.parameters?.docs?.source}}},b.input.parameters={...b.input.parameters,docs:{...b.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link")).toHaveAttribute(
      "href",
      "#reference",
    );
  },
  render: () => (
    <a href="#reference" className={buttonVariants({ variant: "link" })}>
      Open reference
    </a>
  ),
})`,...b.input.parameters?.docs?.source}}},x.input.parameters={...x.input.parameters,docs:{...x.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { nativeButton: false, render: <span /> },
  play: async ({ canvas, userEvent, args }) => {
    const button = canvas.getByRole("button");
    button.focus();
    await userEvent.keyboard("{Enter}");
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
})`,...x.input.parameters?.docs?.source}}},S.input.parameters={...S.input.parameters,docs:{...S.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas }) => {
    await expect(
      getComputedStyle(canvas.getByRole("button")).backgroundColor,
    ).toBe("rgb(160, 229, 205)");
    await expect(getComputedStyle(canvas.getByRole("button")).height).toBe(
      "44px",
    );
  },
})`,...S.input.parameters?.docs?.source}}},C.input.parameters={...C.input.parameters,docs:{...C.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { "aria-pressed": true, children: "selected", variant: "selected" },
  play: async ({ canvas }) => {
    const probe = document.createElement("span");
    probe.style.cssText = "background:Highlight;color:HighlightText";
    document.body.append(probe);
    const expected = getComputedStyle(probe);
    const actual = getComputedStyle(canvas.getByRole("button"));
    try {
      await expect(actual.backgroundColor).toBe(expected.backgroundColor);
      await expect(actual.color).toBe(expected.color);
    } finally {
      probe.remove();
    }
  },
  tags: ["forced-colors"],
})`,...C.input.parameters?.docs?.source}}},w.input.parameters={...w.input.parameters,docs:{...w.input.parameters?.docs,source:{originalSource:`Variants.extend({ globals: { theme: "dark" } })`,...w.input.parameters?.docs?.source}}}})))()}E();export{S as CssCheck,w as DarkVariants,g as Disabled,C as ForcedColorsSelected,y as Hover,v as KeyboardFocus,b as NativeLink,x as NonNativeButton,_ as Pending,p as Primary,h as Sizes,m as Variants,T as __namedExportsOrder};