import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-zKY7CwhN.js";import{s as a}from"./chunk-2VFCK2OC-CbYPBViT.js";import{r as o,t as s}from"./button-B0obWBHS.js";import{a as c,i as l,n as u,r as d,t as f}from"./tooltip-AsC8R7_t.js";import{n as p,r as m,t as h}from"./kbd-BDOei2Fp.js";var g,_,v,y,b,x,S,C,w;function T(){return(T=e((()=>{n(),i(),o(),m(),c(),g=a(),t(),{expect:_,waitFor:v,within:y}=__STORYBOOK_MODULE_TEST__,b=r.meta({component:h,parameters:{docs:{description:{component:`Keys of a keyboard shortcut. In a tooltip, they follow the label of the control that the shortcut runs.`}}},tags:[`ai-generated`]}),x=b.story({render:()=>(0,g.jsxs)(p,{children:[(0,g.jsx)(h,{children:`⌘`}),(0,g.jsx)(h,{children:`⇧`}),(0,g.jsx)(h,{children:`Z`})]})}),S=b.story({play:async({canvasElement:e})=>{let t=await y(e.ownerDocument.body).findByText(`Close window`,{selector:`[data-slot=tooltip-content]`});await v(()=>_(t).toBeVisible()),await _(y(t).getByText(`W`)).toBeVisible()},render:()=>(0,g.jsx)(d,{delay:0,children:(0,g.jsxs)(f,{defaultOpen:!0,children:[(0,g.jsx)(l,{"aria-keyshortcuts":`Shift+W`,render:(0,g.jsx)(s,{variant:`outline`,children:`Close window`})}),(0,g.jsxs)(u,{children:[`Close window`,(0,g.jsxs)(p,{children:[(0,g.jsx)(h,{children:`Shift`}),(0,g.jsx)(h,{children:`W`})]})]})]})})}),C=S.extend({globals:{theme:`dark`}}),w=[`Keys`,`InTooltip`,`DarkInTooltip`],x.input.parameters={...x.input.parameters,docs:{...x.input.parameters?.docs,source:{originalSource:`meta.story({
  render: () => (
    <KbdGroup>
      <Kbd>⌘</Kbd>
      <Kbd>⇧</Kbd>
      <Kbd>Z</Kbd>
    </KbdGroup>
  ),
})`,...x.input.parameters?.docs?.source}}},S.input.parameters={...S.input.parameters,docs:{...S.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvasElement }) => {
    // The tooltip opens in a portal, outside the story's canvas.
    const page = within(canvasElement.ownerDocument.body);
    const tooltip = await page.findByText("Close window", {
      selector: "[data-slot=tooltip-content]",
    });
    await waitFor(() => expect(tooltip).toBeVisible());
    await expect(within(tooltip).getByText("W")).toBeVisible();
  },
  render: () => (
    <TooltipProvider delay={0}>
      <Tooltip defaultOpen>
        <TooltipTrigger
          aria-keyshortcuts="Shift+W"
          render={<Button variant="outline">Close window</Button>}
        />
        <TooltipContent>
          Close window
          <KbdGroup>
            <Kbd>Shift</Kbd>
            <Kbd>W</Kbd>
          </KbdGroup>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ),
})`,...S.input.parameters?.docs?.source}}},C.input.parameters={...C.input.parameters,docs:{...C.input.parameters?.docs,source:{originalSource:`InTooltip.extend({ globals: { theme: "dark" } })`,...C.input.parameters?.docs?.source}}}})))()}T();export{C as DarkInTooltip,S as InTooltip,x as Keys,w as __namedExportsOrder};