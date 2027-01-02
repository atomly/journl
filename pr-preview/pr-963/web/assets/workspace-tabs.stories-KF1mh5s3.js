import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-BZkP7aMU.js";import{s as a}from"./chunk-2VFCK2OC-CbYPBViT.js";import{i as o,n as s,r as c,t as l}from"./workspace-tabs-BLq7DQi0.js";var u,d,f,p,m,h,g,_,v,y,b,x,S,C,w,T,E;function D(){return(D=e((()=>{n(),i(),o(),u=a(),t(),{expect:d,fn:f,waitFor:p}=__STORYBOOK_MODULE_TEST__,m=(e,t)=>({href:`#${e}`,icon:t,id:e,name:e}),h=[m(`Personal`,`House`),m(`Work`,`BriefcaseBusiness`),m(`Garden club`,`🌿`)],g=f(),_=r.meta({args:{currentId:`Personal`,items:h,onReorder:f(),onSelect:f()},component:s,decorators:[e=>(0,u.jsx)(`div`,{className:`w-52 rounded-2xl bg-sidebar p-3 text-sidebar-foreground`,children:(0,u.jsxs)(c,{children:[(0,u.jsx)(e,{}),(0,u.jsx)(l,{onClick:g})]})})]}),v=_.story({play:async({canvas:e,userEvent:t,args:n})=>{await d(e.getByRole(`link`,{name:`Personal`})).toHaveAttribute(`aria-current`,`true`),await t.click(e.getByRole(`link`,{name:`Work`})),await d(n.onSelect).toHaveBeenCalledWith(`Work`),await t.click(e.getByRole(`button`,{name:`New workspace`})),await d(g).toHaveBeenCalled()}}),y=_.story({args:{items:h.slice(0,1)}}),b=[...h,m(`Books`,`BookOpen`),m(`Music`,`Music`),m(`Family`,`Heart`),m(`Photography`,`Camera`),m(`Cooking`,`Coffee`),m(`Languages`,`Globe`)],x=e=>{let t=e.getBoundingClientRect();return e.contains(document.elementFromPoint(t.left+t.width/2,t.top+t.height/2))},S=_.story({args:{items:b},play:async({canvas:e,userEvent:t,args:n})=>{let r=e.getByRole(`slider`,{name:`Workspace groups`});await d(r).toHaveAttribute(`aria-valuetext`,`1 of 3`),r.focus(),await t.keyboard(`{End}`),await d(r).toHaveAttribute(`aria-valuetext`,`3 of 3`),await p(()=>d(x(e.getByRole(`link`,{name:`Languages`}))).toBe(!0)),await d(n.onSelect).not.toHaveBeenCalled()}}),C=_.story({play:async({canvas:e,userEvent:t,args:n})=>{e.getByRole(`link`,{name:`Work`}).focus(),await t.keyboard(`{Alt>}{ArrowLeft}{/Alt}`),await d(n.onReorder).toHaveBeenCalledWith([`Work`,`Personal`,`Garden club`]),await d(n.onSelect).not.toHaveBeenCalled()}}),w=_.story({args:{openingId:`Work`,receiving:!0},play:async({canvas:e})=>{let t=t=>e.getByRole(`link`,{name:t}).querySelector(`svg > rect[pathLength]`);await d(t(`Work`)).toBeVisible(),await d(t(`Personal`)).toBeNull()}}),T=_.story({args:{items:b,receiving:!0},play:async({args:e,canvas:t,userEvent:n})=>{let r=e=>t.getByRole(`link`,{name:e});await d(x(r(`Books`))).toBe(!0),await d(x(r(`Family`))).toBe(!1);let{height:i,right:a,top:o}=r(`Books`).getBoundingClientRect(),s=e=>n.pointer({coords:{clientX:e,clientY:o+i/2},target:r(`Books`)});await s(a-2),await p(()=>d(x(r(`Family`))).toBe(!0)),await s(a-60),await d(e.onSelect).not.toHaveBeenCalled()}}),E=[`Switch`,`OnlyOne`,`Groups`,`KeyboardReorder`,`PageHeldOverAWorkspace`,`PageHeldOverTheEdge`],v.input.parameters={...v.input.parameters,docs:{...v.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent, args }) => {
    await expect(
      canvas.getByRole("link", { name: "Personal" }),
    ).toHaveAttribute("aria-current", "true");
    await userEvent.click(canvas.getByRole("link", { name: "Work" }));
    await expect(args.onSelect).toHaveBeenCalledWith("Work");
    await userEvent.click(
      canvas.getByRole("button", { name: "New workspace" }),
    );
    await expect(onCreate).toHaveBeenCalled();
  },
})`,...v.input.parameters?.docs?.source}}},y.input.parameters={...y.input.parameters,docs:{...y.input.parameters?.docs,source:{originalSource:`meta.story({ args: { items: items.slice(0, 1) } })`,...y.input.parameters?.docs?.source}}},S.input.parameters={...S.input.parameters,docs:{...S.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { items: nine },
  play: async ({ canvas, userEvent, args }) => {
    const dots = canvas.getByRole("slider", { name: "Workspace groups" });
    await expect(dots).toHaveAttribute("aria-valuetext", "1 of 3");
    dots.focus();
    await userEvent.keyboard("{End}");
    await expect(dots).toHaveAttribute("aria-valuetext", "3 of 3");
    await waitFor(() =>
      expect(inView(canvas.getByRole("link", { name: "Languages" }))).toBe(
        true,
      ),
    );
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
})`,...S.input.parameters?.docs?.source},description:{story:`Dots appear from the fifth workspace. They look around without switching.`,...S.input.parameters?.docs?.description}}},C.input.parameters={...C.input.parameters,docs:{...C.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent, args }) => {
    canvas.getByRole("link", { name: "Work" }).focus();
    await userEvent.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    await expect(args.onReorder).toHaveBeenCalledWith([
      "Work",
      "Personal",
      "Garden club",
    ]);
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
})`,...C.input.parameters?.docs?.source}}},w.input.parameters={...w.input.parameters,docs:{...w.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { openingId: "Work", receiving: true },
  play: async ({ canvas }) => {
    const ring = (name: string) =>
      canvas
        .getByRole("link", { name })
        .querySelector("svg > rect[pathLength]");
    await expect(ring("Work")).toBeVisible();
    await expect(ring("Personal")).toBeNull();
  },
})`,...w.input.parameters?.docs?.source},description:{story:`A page is held over Work. The ring fills, and then the sidebar shows Work.`,...w.input.parameters?.docs?.description}}},T.input.parameters={...T.input.parameters,docs:{...T.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { items: nine, receiving: true },
  play: async ({ args, canvas, userEvent }) => {
    const icon = (name: string) => canvas.getByRole("link", { name });
    await expect(inView(icon("Books"))).toBe(true);
    await expect(inView(icon("Family"))).toBe(false);
    const { height, right, top } = icon("Books").getBoundingClientRect();
    const hold = (clientX: number) =>
      userEvent.pointer({
        coords: { clientX, clientY: top + height / 2 },
        target: icon("Books"),
      });
    await hold(right - 2);
    await waitFor(() => expect(inView(icon("Family"))).toBe(true));
    // Away from the edge, this group stays.
    await hold(right - 60);
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
})`,...T.input.parameters?.docs?.source},description:{story:`A page is held over the edge, which brings up the next group of icons.`,...T.input.parameters?.docs?.description}}}})))()}D();export{S as Groups,C as KeyboardReorder,y as OnlyOne,w as PageHeldOverAWorkspace,T as PageHeldOverTheEdge,v as Switch,E as __namedExportsOrder};