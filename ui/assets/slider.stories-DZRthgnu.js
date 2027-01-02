import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-CMZX60go.js";import{t as a}from"./react-BGJ90fIb.js";import{s as o}from"./chunk-2VFCK2OC-CbYPBViT.js";import{n as s,t as c}from"./slider-BaR7AV-H.js";function l({onShow:e}){let[t,n]=(0,u.useState)(0);return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsxs)(`p`,{children:[`Group `,t+1]}),(0,d.jsx)(c,{"aria-label":`Groups`,max:3,onValueChange:t=>{let r=Array.isArray(t)?t[0]:t;n(r),e(r)},value:t,variant:`dots`})]})}var u,d,f,p,m,h,g,_,v,y,b,x;function S(){return(S=e((()=>{n(),u=a(),i(),s(),d=o(),t(),{expect:f,fn:p,userEvent:m,waitFor:h}=__STORYBOOK_MODULE_TEST__,g=r.meta({args:{onShow:p()},component:l,title:`Slider/Dots`}),_=e=>{let t=e.getByRole(`slider`).closest(`[data-slot=slider]`);if(!t)throw Error(`Missing the dots`);return t},v=g.story({play:async({canvas:e})=>{let t=_(e),{left:n,top:r,width:i}=t.getBoundingClientRect(),a=(e,t=8)=>({clientX:n+i*e,clientY:r+t}),o=t.firstElementChild??t,s=m.setup();await s.pointer({coords:a(0),keys:`[MouseLeft>]`,target:o}),await h(()=>f(t.getBoundingClientRect().width).toBeGreaterThan(i+10)),await s.pointer({coords:a(3,90),target:o}),await f(e.getByText(`Group 4`)).toBeVisible(),await s.pointer({coords:a(-1,90),target:o}),await f(e.getByText(`Group 1`)).toBeVisible(),await s.pointer({keys:`[/MouseLeft]`,target:o}),await h(()=>f(t.getBoundingClientRect().width).toBeCloseTo(i,0))}}),y=g.story({play:async({args:e,canvas:t})=>{let n=_(t),{left:r,top:i,width:a}=n.getBoundingClientRect();await m.pointer({coords:{clientX:r+a*2/3,clientY:i+8},keys:`[MouseLeft]`,target:n.firstElementChild??n}),await f(t.getByText(`Group 3`)).toBeVisible(),await f(e.onShow).toHaveBeenCalledExactlyOnceWith(2)}}),b=g.story({play:async({canvas:e})=>{let t=e.getByRole(`slider`,{name:`Groups`});await f(t).toHaveAttribute(`aria-valuetext`,`1 of 4`),await m.tab(),await f(t).toHaveFocus(),await m.keyboard(`{ArrowRight}{ArrowRight}{ArrowRight}`),await f(t).toHaveAttribute(`aria-valuetext`,`4 of 4`),await m.keyboard(`{Home}`),await f(e.getByText(`Group 1`)).toBeVisible()}}),x=[`PressAndSlide`,`PressADot`,`Keyboard`],v.input.parameters={...v.input.parameters,docs:{...v.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas }) => {
    const row = dots(canvas);
    const { left, top, width } = row.getBoundingClientRect();
    const at = (part: number, below = 8) => ({
      clientX: left + width * part,
      clientY: top + below,
    });
    const target = row.firstElementChild ?? row;
    // One user, who still holds on when the finger moves.
    const user = userEvent.setup();
    await user.pointer({ coords: at(0), keys: "[MouseLeft>]", target });
    await waitFor(() =>
      expect(row.getBoundingClientRect().width).toBeGreaterThan(width + 10),
    );
    await user.pointer({ coords: at(3, 90), target });
    await expect(canvas.getByText("Group 4")).toBeVisible();
    await user.pointer({ coords: at(-1, 90), target });
    await expect(canvas.getByText("Group 1")).toBeVisible();
    await user.pointer({ keys: "[/MouseLeft]", target });
    await waitFor(() =>
      expect(row.getBoundingClientRect().width).toBeCloseTo(width, 0),
    );
  },
})`,...v.input.parameters?.docs?.source},description:{story:`They grow when a finger comes down, and follow it, also beside the row.`,...v.input.parameters?.docs?.description}}},y.input.parameters={...y.input.parameters,docs:{...y.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas }) => {
    const row = dots(canvas);
    const { left, top, width } = row.getBoundingClientRect();
    await userEvent.pointer({
      coords: { clientX: left + (width * 2) / 3, clientY: top + 8 },
      keys: "[MouseLeft]",
      target: row.firstElementChild ?? row,
    });
    await expect(canvas.getByText("Group 3")).toBeVisible();
    await expect(args.onShow).toHaveBeenCalledExactlyOnceWith(2);
  },
})`,...y.input.parameters?.docs?.source},description:{story:`A press on a dot shows its group.`,...y.input.parameters?.docs?.description}}},b.input.parameters={...b.input.parameters,docs:{...b.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas }) => {
    const slider = canvas.getByRole("slider", { name: "Groups" });
    await expect(slider).toHaveAttribute("aria-valuetext", "1 of 4");
    await userEvent.tab();
    await expect(slider).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
    await expect(slider).toHaveAttribute("aria-valuetext", "4 of 4");
    await userEvent.keyboard("{Home}");
    await expect(canvas.getByText("Group 1")).toBeVisible();
  },
})`,...b.input.parameters?.docs?.source},description:{story:`A screen reader hears one slider, and where it is.`,...b.input.parameters?.docs?.description}}}})))()}S();export{b as Keyboard,y as PressADot,v as PressAndSlide,x as __namedExportsOrder};