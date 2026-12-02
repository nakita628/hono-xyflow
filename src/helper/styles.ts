/**
 * The stylesheet of a flow. The class names and the `--xy-*` variables are those of React Flow, so CSS written
 * for it applies. It is rendered in a `<style>` inside the flow: nothing has to be imported.
 */
export const styles = `
.react-flow{position:relative;width:100%;height:100%;overflow:hidden;overflow:clip;z-index:0;direction:ltr;box-sizing:border-box;
--xy-edge-stroke:#b1b1b7;--xy-edge-stroke-width:1;--xy-edge-stroke-selected:#555;--xy-connectionline-stroke:#b1b1b7;--xy-connectionline-stroke-width:1;
--xy-node-color:#222;--xy-node-border:1px solid #1a192b;--xy-node-background-color:#fff;--xy-node-group-background-color:rgba(240,240,240,.25);--xy-node-boxshadow-selected:0 0 0 .5px #1a192b;--xy-node-border-radius:3px;
--xy-handle-background-color:#1a192b;--xy-handle-border-color:#fff;
--xy-background-color:transparent;--xy-background-pattern-dots-color:#91919a;--xy-background-pattern-lines-color:#eee;--xy-background-pattern-cross-color:#e2e2e2;
--xy-minimap-background-color:#fff;--xy-minimap-mask-background-color:rgba(240,240,240,.6);--xy-minimap-node-background-color:#e2e2e2;
--xy-controls-button-background-color:#fefefe;--xy-controls-button-background-color-hover:#f4f4f4;--xy-controls-button-color:#222;--xy-controls-button-border-color:#eee;--xy-controls-box-shadow:0 0 2px 1px rgba(0,0,0,.08);
--xy-selection-background-color:rgba(0,89,220,.08);--xy-selection-border:1px dotted rgba(0,89,220,.8);
--xy-edge-label-background-color:#fff;--xy-edge-label-color:#222;--xy-invalid-color:#ff5b5b;
background-color:var(--xy-background-color)}
.react-flow.dark{color-scheme:dark;
--xy-edge-stroke:#3e3e3e;--xy-edge-stroke-selected:#727272;--xy-connectionline-stroke:#b1b1b7;
--xy-node-color:#f8f8f8;--xy-node-border:1px solid #3c3c3c;--xy-node-background-color:#1e1e1e;--xy-node-group-background-color:rgba(240,240,240,.25);--xy-node-boxshadow-selected:0 0 0 .5px #999;
--xy-handle-background-color:#bebebe;--xy-handle-border-color:#1e1e1e;
--xy-background-color:#141414;--xy-background-pattern-dots-color:#777;--xy-background-pattern-lines-color:#333;--xy-background-pattern-cross-color:#3e3e3e;
--xy-minimap-background-color:#141414;--xy-minimap-mask-background-color:rgba(60,60,60,.6);--xy-minimap-node-background-color:#2b2b2b;
--xy-controls-button-background-color:#2b2b2b;--xy-controls-button-background-color-hover:#3e3e3e;--xy-controls-button-color:#f8f8f8;--xy-controls-button-border-color:#5b5b5b;
--xy-edge-label-background-color:#141414;--xy-edge-label-color:#f8f8f8}
.react-flow *,.react-flow *::before,.react-flow *::after{box-sizing:border-box}
.react-flow__renderer,.react-flow__pane{position:absolute;top:0;left:0;width:100%;height:100%}
.react-flow__pane{z-index:1;touch-action:none;cursor:grab}
.react-flow__pane.dragging{cursor:grabbing}
.react-flow__pane.selection{cursor:crosshair}
.react-flow__pane.static{cursor:default}
.react-flow__viewport{position:absolute;top:0;left:0;width:100%;height:100%;transform-origin:0 0;pointer-events:none;z-index:2}
.react-flow__edges{position:absolute;top:0;left:0;width:100%;height:100%;overflow:visible;pointer-events:none}
.react-flow__edge{pointer-events:visibleStroke;cursor:pointer;outline:none}
.react-flow__edge-path,.react-flow__connection-path{fill:none;stroke:var(--xy-edge-stroke);stroke-width:var(--xy-edge-stroke-width)}
.react-flow__connection-path{stroke:var(--xy-connectionline-stroke);stroke-width:var(--xy-connectionline-stroke-width)}
.react-flow__connection.invalid .react-flow__connection-path{stroke:var(--xy-invalid-color)}
.react-flow__connection{pointer-events:none}
.react-flow__edge.selected .react-flow__edge-path,.react-flow__edge:focus-visible .react-flow__edge-path{stroke:var(--xy-edge-stroke-selected)}
.react-flow__edge.animated .react-flow__edge-path{stroke-dasharray:5;animation:xy-dashdraw .5s linear infinite}
.react-flow__edge-interaction{fill:none;stroke:transparent;stroke-opacity:0}
.react-flow__edge-textwrapper{pointer-events:all}
.react-flow__edge-textbg{fill:var(--xy-edge-label-background-color)}
.react-flow__edge-text{font-size:10px;fill:var(--xy-edge-label-color);pointer-events:none;user-select:none;-webkit-user-select:none}
.react-flow__arrowhead polyline{stroke:var(--xy-edge-stroke)}
.react-flow__arrowhead polyline.arrowclosed{fill:var(--xy-edge-stroke)}
.react-flow__edgelabel-renderer,.react-flow__viewport-portal{position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;user-select:none;-webkit-user-select:none}
.react-flow__nodes{position:absolute;top:0;left:0;pointer-events:none;transform-origin:0 0}
.react-flow__node{position:absolute;top:0;left:0;user-select:none;-webkit-user-select:none;pointer-events:all;transform-origin:0 0;cursor:default;outline:none}
.react-flow__node.draggable{cursor:grab}
.react-flow__node.draggable.dragging{cursor:grabbing}
.react-flow__node-default,.react-flow__node-input,.react-flow__node-output,.react-flow__node-group{padding:10px;border-radius:var(--xy-node-border-radius);width:150px;font-size:12px;color:var(--xy-node-color);text-align:center;border:var(--xy-node-border);background-color:var(--xy-node-background-color)}
.react-flow__node-default.selected,.react-flow__node-input.selected,.react-flow__node-output.selected,.react-flow__node-group.selected,.react-flow__node-default:focus-visible,.react-flow__node-input:focus-visible,.react-flow__node-output:focus-visible,.react-flow__node-group:focus-visible{box-shadow:var(--xy-node-boxshadow-selected)}
.react-flow__node-group{background-color:var(--xy-node-group-background-color)}
.react-flow__handle{position:absolute;pointer-events:none;min-width:5px;min-height:5px;width:6px;height:6px;background-color:var(--xy-handle-background-color);border:1px solid var(--xy-handle-border-color);border-radius:100%}
.react-flow__handle.connectable{pointer-events:all;cursor:crosshair}
.react-flow__handle-top{top:0;left:50%;transform:translate(-50%,-50%)}
.react-flow__handle-bottom{top:auto;bottom:0;left:50%;transform:translate(-50%,50%)}
.react-flow__handle-left{top:50%;left:0;transform:translate(-50%,-50%)}
.react-flow__handle-right{top:50%;right:0;transform:translate(50%,-50%)}
.react-flow__edgeupdater{cursor:move;pointer-events:all}
.react-flow__toolbars{position:absolute;top:0;left:0;z-index:5;pointer-events:none}
.react-flow__node-toolbar{position:absolute;top:0;left:0;pointer-events:all}
.react-flow__resize-control{position:absolute}
.react-flow__resize-control.left,.react-flow__resize-control.right{cursor:ew-resize}
.react-flow__resize-control.top,.react-flow__resize-control.bottom{cursor:ns-resize}
.react-flow__resize-control.top.left,.react-flow__resize-control.bottom.right{cursor:nwse-resize}
.react-flow__resize-control.bottom.left,.react-flow__resize-control.top.right{cursor:nesw-resize}
.react-flow__resize-control.handle{width:7px;height:7px;border:1px solid #fff;border-radius:1px;background-color:var(--xy-resize-background-color,#3367d9);translate:-50% -50%}
.react-flow__resize-control.handle.left{left:0;top:50%}
.react-flow__resize-control.handle.right{left:100%;top:50%}
.react-flow__resize-control.handle.top{left:50%;top:0}
.react-flow__resize-control.handle.bottom{left:50%;top:100%}
.react-flow__resize-control.handle.top.left,.react-flow__resize-control.handle.bottom.left{left:0}
.react-flow__resize-control.handle.top.right,.react-flow__resize-control.handle.bottom.right{left:100%}
.react-flow__resize-control.line{background:transparent}
.react-flow__resize-control.line::after{content:'';position:absolute;background-color:var(--xy-resize-background-color,#3367d9)}
.react-flow__resize-control.line.left,.react-flow__resize-control.line.right{top:0;width:7px;height:100%;translate:-50% 0}
.react-flow__resize-control.line.left{left:0}
.react-flow__resize-control.line.right{left:100%}
.react-flow__resize-control.line.left::after,.react-flow__resize-control.line.right::after{left:3px;top:0;width:1px;height:100%}
.react-flow__resize-control.line.top,.react-flow__resize-control.line.bottom{left:0;height:7px;width:100%;translate:0 -50%}
.react-flow__resize-control.line.top{top:0}
.react-flow__resize-control.line.bottom{top:100%}
.react-flow__resize-control.line.top::after,.react-flow__resize-control.line.bottom::after{top:3px;left:0;height:1px;width:100%}
.react-flow__selection{position:absolute;top:0;left:0;z-index:6;pointer-events:none;background:var(--xy-selection-background-color);border:var(--xy-selection-border)}
.react-flow__background{position:absolute;top:0;left:0;width:100%;height:100%;z-index:-1;pointer-events:none}
.react-flow__background-pattern.dots{fill:var(--xy-background-pattern-dots-color)}
.react-flow__background-pattern.lines{stroke:var(--xy-background-pattern-lines-color)}
.react-flow__background-pattern.cross{stroke:var(--xy-background-pattern-cross-color)}
.react-flow__panel{position:absolute;z-index:5;margin:15px}
.react-flow__panel.top{top:0}.react-flow__panel.bottom{bottom:0}.react-flow__panel.left{left:0}.react-flow__panel.right{right:0}
.react-flow__panel.top.center,.react-flow__panel.bottom.center{left:50%;transform:translateX(-50%);margin-left:0;margin-right:0}
.react-flow__panel.center.left,.react-flow__panel.center.right{top:50%;transform:translateY(-50%);margin-top:0;margin-bottom:0}
.react-flow__controls{display:flex;flex-direction:column;box-shadow:var(--xy-controls-box-shadow)}
.react-flow__controls.horizontal{flex-direction:row}
.react-flow__controls-button{display:flex;justify-content:center;align-items:center;width:26px;height:26px;padding:4px;border:none;border-bottom:1px solid var(--xy-controls-button-border-color);background:var(--xy-controls-button-background-color);color:var(--xy-controls-button-color);cursor:pointer;user-select:none}
.react-flow__controls-button:hover{background:var(--xy-controls-button-background-color-hover)}
.react-flow__controls-button:disabled{pointer-events:none;opacity:.4}
.react-flow__controls-button:last-child{border-bottom:none}
.react-flow__controls-button svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round}
.react-flow__minimap{background:var(--xy-minimap-background-color);line-height:0}
.react-flow__minimap-svg{display:block}
.react-flow__minimap-mask{fill:var(--xy-minimap-mask-background-color)}
.react-flow__minimap-node{fill:var(--xy-minimap-node-background-color)}
.react-flow__attribution{display:none}
@keyframes xy-dashdraw{from{stroke-dashoffset:10}}
`
  .replaceAll('\n', '')
  .trim();
