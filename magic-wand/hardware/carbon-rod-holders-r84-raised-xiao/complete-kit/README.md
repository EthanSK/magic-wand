# R84 complete wand holder kit

[Original failed-trial print file](exports/R84-Complete-Wand-Holder-Kit-A1-mini-PETG-print-only.3mf) · [Editable layout](exports/layout.3mf) · [Assembly guide](../exports/assembly-guide.json) · [Checks and file hashes](exports/review.json)

**This physical trial failed.** The printer was stopped on layer 9 after loose red extrusion accumulated on the regular hinge-pin clip’s square pad. That pad was still visible, with material also hanging from the parked nozzle. The initiating cause remains unknown.

All 12 pieces fit on one textured PEI plate. Bambu Studio 2.9.1.70 estimates **3 h 17 min and 27.79 g of PETG**, including the separate Smooth timelapse tower. The native file has 276 layers at 0.2 mm, with a 0.4 mm nozzle, a 245 °C print temperature and a 60 °C bed. The linked file preserves the exact instructions used for that trial.

![Sliced plate with all twelve pieces and the timelapse tower](exports/tray.png)

| Quantity | Piece | Source and handling |
| ---: | --- | --- |
| 1 | Fixed key carrier | R79 shape on R81's five independent removable pads. Cut the six small tabs while supporting the body. [Pad removal diagram](../../carbon-rod-holders-r81-breakaway-base/exports/removing-the-base.png) |
| 1 | Hinged DFRobot touch paddle | R77 moving part with its R78 print base. Support the paddle when removing its base. |
| 1 | Two-post DFRobot bar | Both through-board posts are on this R80 bar. |
| 2 | Left and right board clips | R59 easy-fit clips for the posts. |
| 1 | Standard hinge pin | R61 pin, retained by a centre clip. |
| 2 | Centre pin clips | R82 fit. Install one and keep the spare. |
| 1 | Slide-in OP1 retainer | R82 slide. Hold its front bridge when peeling away its pad. |
| 1 | Raised XIAO holder | R84 with the four wide feet used on the completed holder trial. Support its sides and cut its six ties. |
| 1 | Sliding XIAO keeper | R83 keeper. Peel its brim from the spring slit and wire route before assembly. |
| 1 | Cable clip | The R22 clip has twelve cable positions. Its R51 viewer reference removes zero-area triangles from the same part. |

## What the slice checks establish

- The primary slice and a native reopen and re-slice passed **147 clearance checks each**. They include the key sockets, battery, rod, hinge, touch-board posts, OP1 retainer, XIAO wire and USB paths, and cable clip. The keeper's as-printed brim enters the wire path. The route clears after brim removal. [Primary clearances](exports/fit-kit.json) · [Reopened clearances](exports/reopened-fit-kit.json)
- The minimum gap between first-layer bases was **4.76 mm**. All deposition, including bead width, was at least **2.41 mm** inside the 180 mm bed. The component toolpaths had a minimum projected separation of **3.565 mm**. All twelve components and the independent tower had deposited first- and second-layer attachment. [Bases](exports/bases.json) · [Machine and part spacing](exports/separation-and-machine.json)
- The fixed carrier's six disposable tabs measured **8.971 mm²** combined across the same six section planes used for R81. The raised XIAO holder's six wide-foot ties measured **2.22 mm²** combined. Its front stop faces retained **1.818 and 1.817 mm²** of material. The OP1 retainer arms retained minimum sections of **4.198 and 4.205 mm²**. [Joints and bridge roads](exports/joint-kit.json) · [XIAO stop, wall and arm sections](exports/structural-sections.json)
- The keeper's four exposed span walls run at **16 mm/s with 100% fan**. The centre fill runs at **16 mm/s with 50% fan** on this larger plate. Over the unsupported section it contacts two previously deposited parallel walls, overlapping each by **0.043 mm** in the toolpath. Inspect this span for sag before threading wires or latching the keeper.
- With each component translated back to its donor position, the raised holder's deposited samples, widths and heights match the corresponding checked wide-base primary and reopened slices at 0.001 mm registration. The other parts' largest sample-and-radius difference was **0.076 mm** with sampling every 0.12 mm, including arcs. There were no new unresolved unsupported runs. [Primary comparison](exports/donor-deposition.json) · [Reopened holder comparison](exports/reopened-wide-holder-roundtrip.json)

Plate adhesion, physical release, the owned USB plug, the actual wire bundle and click fit depend on the print and hardware. The earlier XIAO-only wide-foot trial completed. The layer-9 stop produced no usable complete kit. The [nine-piece key-holder trial](../key-kit/README.md) uses slower toolpaths on the two hinge-pin clips.

## Rebuilding

Use the existing A1 mini project CAD environment and its serial geometry runner. In the commands below, paths to scripts are relative to this folder. Choose separate empty scratch directories for `PRIMARY` and `REOPENED`. `SEEDED_USB_SHELL` is solid 1169 extracted from the Seeed source as documented in the [R84 build notes](../README.md). `WIDE_REOPENED` holds the earlier wide-base reopened native archive, checked against its published receipt.

1. Run `kit84.py PRIMARY` to compose the named donor owners. Each keeps its original model resources, support geometry, modifiers and layer-height options. Only in-plane translation and internal object IDs change.
2. Run `../../carbon-rod-holders-r83-wired-xiao/slice83.py PRIMARY` followed by the same script with `REOPENED --reopen-from PRIMARY`.
3. Run `check84kit.py bed PRIMARY REOPENED`, `fitkit.py SEEDED_USB_SHELL ../exports/yaw-legal.json PRIMARY REOPENED`, `sectionkit.py PRIMARY REOPENED` and `depositkit.py PRIMARY REOPENED`.
4. Run `depositkit.py --match-reopened-holder REOPENED WIDE_REOPENED` to compare like-for-like native reopens. Run `check84kit.py wrap PRIMARY` and `releasekit.py PRIMARY REOPENED` to bind the checked instructions, hashes and inventory. The release checks that every printed mesh matches the current guide, including the cable clip's documented reference-mesh cleanup.
