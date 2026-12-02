# R87 OP1 friction-fit holder

[Open the OP1 assembly guide](../carbon-rod-holders/assembly/?version=r87&component=keys&view=op1_clips)

The fixed key holder retains the OP1 switch board independently of the moving touchpad. One short, rounded peg enters the mounting hole at the rounded end of the PCB. Its spring applies light sideways pressure toward two pads on the board edge. A shelf supports the board under the switch. The three small metal switch sockets each have a separate clearance hole.

## Assembly

1. Lift the touchpad clear and remove the black mouse switch from the OP1 board. Thread the loose white plug up through the holder from below, then connect it to the board.
2. Match the three metal sockets to their holes. Lower the board level until its large mounting hole meets the rounded peg. Press on the laminate at the edges until it rests on the shelf.
3. Insert the black switch and lower the touchpad. Check the switch clicks, releases and stays seated when the paddle is lifted. Use the existing paddle, hinge pin and clip.
4. To remove the board, lift the paddle, remove the switch and free the lead. Use the recess at the short end to lift the board edges evenly off the peg.

## Board reference and fit

The R86 edge catches missed the fitted board. The R86 model used a 10 mm wide rectangle with 1.6 mm laminate. The replacement follows the stepped outline of the Endgame Gear OP1 Universal Switch Set PCB. Its model is scaled from product images using the 5.08 mm switch-contact pitch. The narrow section measures about 6.2 mm across. The model uses a nominal laminate thickness of 0.8 mm and mounting-hole diameter of 4.4 mm. These are estimates. The seat lifts the thinner board so the fitted switch stays at the existing click height. [Endgame Gear kit](https://endgamegear.com/products/op1-universal-switch-set) · [Reference measurements](exports/reference87.json)

The offset peg moves sideways approximately 1.2 mm as the nominal board seats. The carrier was checked across mounting-hole diameters of 4.0–4.8 mm and laminate thicknesses of 0.6–1.0 mm. The checks cover the white plug entering from below, all three metal sockets lowering through the floor, the board being removed and the assembled paddle swinging through 40 degrees. [Fit checks](exports/design87.json) · [Assembly motion checks](exports/motion87.json)

Pull-out force, accumulated print variation and click feel require a trial with the actual board. After the print cools, support the carrier next to each attachment as you separate it from the adhesion base. [Base removal diagram](../carbon-rod-holders-r81-breakaway-base/exports/removing-the-base.png)

## Print

The A1 mini plate contains one fixed key carrier on its removable base. The sliced peg has at least 0.37 mm of clearance at first entry across the tested mounting-hole and position estimates. The slicer estimates 18.45 g of PETG and 2 hours 20 minutes. [Print file](exports/R87-Friction-OP1-Key-Carrier-A1-mini-PETG-print-only.3mf) · [Editable plate](exports/layout.3mf) · [Native slice review](exports/plate-review.json)

[Physical fit result and replacement measurements](fit-feedback.md)
