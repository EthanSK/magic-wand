"""Speed limit for the two layers that first print the keeper's suspended rear strap."""
BRIDGE_FEED_MM_S=16

def first_strap_layers(first_height):
    # The bottom of the strap lies on the layer boundary. The slicer selects
    # by layer midpoint, so this covers the first two bridge/supporting roads.
    limit=str(BRIDGE_FEED_MM_S)
    speeds=('outer_wall_speed','inner_wall_speed','bridge_speed','gap_infill_speed',
            'internal_solid_infill_speed','sparse_infill_speed','top_surface_speed',
            'overhang_1_4_speed','overhang_2_4_speed','overhang_3_4_speed','overhang_4_4_speed',
            'overhang_totally_speed')
    return [format(first_height,'.4g'),format(first_height+.4,'.4g'),
            {'layer_height':'0.2',**{key:limit for key in speeds}}]
