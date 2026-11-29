# NavigatorX

NavigatorX adds movable canvas buttons that pan and zoom to a target in the open workflow or subgraph. Each button has a small gear menu. Targets, views, shortcuts, and button positions are saved with the workflow.

## Add a destination

| Destination | Where to right-click | Menu action |
|---|---|---|
| A node | The node | **WorkflowX: Create NavigatorX for this node** |
| A group | The group title bar | **WorkflowX: Create NavigatorX for this group** |
| A fixed location | Empty canvas or empty space inside a group | **WorkflowX: Add NavigatorX canvas point** |

Save a name for a canvas point and a linked button appears just below the location. The point itself is invisible and stays at its coordinates when nearby nodes or groups move. Node and group destinations follow the selected item.

You can also add **NavigatorX** from the **WorkflowX** node menu. Click its gear to choose an existing destination in **Target**. **Find a target** filters the dropdown by name, type, or ID.

## Set the view and shortcut

1. Open the button's gear. **Button label** controls the displayed name. Leave it blank to use the target name. When the target is a canvas point, **Point name** edits the shared destination name separately.
2. Set **Left (px)** and **Top (px)** to place the target relative to the top-left of the visible canvas. Negative values move that edge past the visible origin. Leave **Zoom (%)** blank to keep the current zoom, or enter a percentage. **Set to current zoom** saves the current percentage.
3. Choose an optional shortcut number from **0–9**. The dropdown marks numbers used by another target as **(unavailable)**. Multiple buttons for the same target share its number.
4. If the target has multiple buttons, set **Use for shortcut and toolbar** on the button whose padding and zoom you want both actions to use. With one button, that view is selected automatically.

Click a button to use its own view. Click the NavigatorX toolbar icon or press the assigned number to use the default view. The toolbar shows one entry per target, using the default button's label when set or the target name when blank. Shortcuts are scoped to the open canvas and are ignored while editing a field.

## Copy, move, and arrange buttons

- Use **Duplicate** in the gear menu or copy and paste a selected button. The copy keeps its saved settings and can be edited independently. The existing shortcut and toolbar default stays selected.
- Shift-click to select several buttons. Drag a selected NavigatorX button to move all selected NavigatorX buttons together.
- Right-click a selected button and choose **WorkflowX: Arrange NavigatorX buttons**. **Vertical** and **Horizontal** arrange the buttons immediately. **Grid** lets you enter rows and columns with enough slots for the selection. Layouts leave one canvas pixel between buttons and move only the selected NavigatorX buttons.
- Press **Delete** to remove selected buttons. To remove the invisible destination itself, open the NavigatorX toolbar and choose **Manage canvas points…**. Click **Delete** beside the point. Its linked buttons stay available to reassign in their gear menus.

[Read the node reference](../README.md#navigatorx)
