"""Measurement notebook for the original EGG-SP-U1 manufacturer render.

No vendor pixels are needed to regenerate the bought-part meshes. To repeat
the image fits, supply the unmodified 2000 px distributor JPEG to --refit.
Pillow, OpenCV and SciPy are used only for that optional pixel-level audit.
"""
import hashlib
from pathlib import Path
import numpy as np

PRODUCT = 'https://endgamegear.com/products/op1-universal-switch-set'
IMAGE = 'https://archisite.co.jp/wp-content/uploads/2024/08/Endgame-Gear-OP1-Switch-Set-Universal_0003.jpg'
IMAGE_SHA256 = 'f6a05e4341c5cab2d0810273349a602e068871233f633f3c2ffcd9b0ff6975ac'
DATASHEET = 'https://media.digikey.com/pdf/Data%20Sheets/Omron%20PDFs/D2FC_Datasheet_EN.pdf'
# Pixel-to-board-plane homographies; two distinct board poses in one render.
# Coordinates are local to each crop, v=0 at middle switch contact for metrology.
FRONT = np.array([[.02406604054,.03537573089,-21.2166449256],
                  [.04376735683,.00367742525,-14.8706757212],
                  [-.00036856103,-.00028340584,1.]])
BACK = np.array([[.01052937159,.04269948223,-13.1409842918],
                 [-.03585797112,.00253488872,17.4480273311],
                 [-.00016551866,-.00026213153,1.]])
BACK_ROOTS = ((619,155),(499.5,184.8),(377,214.7))
BACK_TIPS = ((646,199),(525,230),(399,262))
FRONT_ROOTS = ((206.55,459.21),(306.65,390.94),(400.18,327.12))
SILK = ((189,400),(183,531),(428,359),(444,228))


def transform(points, matrix):
    pts = np.atleast_2d(points)
    result = np.c_[pts, np.ones(len(pts))] @ matrix.T
    return result[:,:2] / result[:,2:]


def normal_projection(point, matrix):
    # Weak-perspective approximation local to a measured straight edge. Under
    # an isotropic camera, the longer singular value gives the local scale and
    # the shorter one gives the cosine of the surface tilt. This is a thickness
    # estimate; the renderer's focal length/principal point are unpublished.
    x, y = point
    xy = transform([(x,y),(x+.001,y),(x,y+.001)],matrix)
    jacobian = np.linalg.inv(np.column_stack((xy[1]-xy[0],xy[2]-xy[0]))/.001)
    directions, s, _ = np.linalg.svd(jacobian)
    return np.linalg.solve(jacobian,directions[:,1]*np.sqrt(s[0]**2-s[1]**2))


def measurements():
    depth = []
    for root, tip in zip(BACK_ROOTS,BACK_TIPS):
        base, end = transform((root,tip),BACK)
        normal = normal_projection(root,BACK)
        depth.append(round(abs(np.dot(end-base,normal)/np.dot(normal,normal)),3))
    # Manual front outline landmarks in the rectified image: 34 px/mm, v=-14
    # on the left, u=-6 at top. Use the boundary of the front face, excluding
    # the band of glass-fibre laminate seen edge-on and the far eyelet wall.
    eye_boxes = [(86,120,247,270),(713,119,857,266)]
    front_eyes = []
    for x0,y0,x1,y1 in eye_boxes:
        front_eyes.append(dict(center_uv=[round((y0+y1)/68-6,2),round((x0+x1)/68-14+1.95,2)],
                               diameters_uv=[round((y1-y0)/34,2),round((x1-x0)/34,2)]))
    thick = []
    for mat, center, displacement in [
        (FRONT,FRONT_ROOTS[1],(91-58)/34),
        (BACK,BACK_ROOTS[1],np.diff(transform([(500,109),(500,122)],BACK)[:,0])[0])]:
        thick.append(round(abs(displacement/normal_projection(center,mat)[0]),2))
    return dict(product_url=PRODUCT, stock_render_url=IMAGE, stock_render_sha256=IMAGE_SHA256,
                switch_terminal_pitch_source=DATASHEET,
                drawing='Omron D2FC datasheet, straight PCB terminals: 5.08 mm nominal, '
                        'body 12.8 × 5.8 mm. Pitch supplies scale; body dimensions are not PCB dimensions.',
                front_crop=dict(box=[1410,1200,1830,1610], resized=[650,635], plane_matrix=FRONT.tolist()),
                rear_crop=dict(box=[990,1260,1555,1545], resized=[790,399], plane_matrix=BACK.tolist()),
                electrical_socket_plane_points_uv={
                    name:transform(points,matrix).round(3).tolist() for name,points,matrix in
                    [('front',FRONT_ROOTS,FRONT),('rear',BACK_ROOTS,BACK)]},
                dimension_reconstruction='Rectify the switch-side rectangular silkscreen and fit circular socket '
                    'flanges to the 5.08 mm pitch. Independently rectify the other board using the outer rim '
                    'of each circular mounting opening on its near face and three socket mounting centers. '
                    'Barrel tips are off-plane and excluded from scale. Front and rear share one source render.',
                front_mounting_holes=front_eyes,
                rear_mounting_holes=[dict(center_uv=[-.04,-6.56],diameter=4.40),
                                     dict(center_uv=[.05,11.49],diameter=4.40)],
                ranges_traced_mm=dict(front_narrow_width=[6.0,6.3], back_narrow_width=[6.3,6.5],
                                     front_wide_width=[7.2,7.5], back_wide_width=[7.6,8.0]),
                thickness_from_separate_faces_mm=thick, underside_three_socket_depths_mm=depth,
                connector='Underside uses one white three-position harness connector; plug body obscures the '
                    'mating surfaces. The switch-side image shows three header tails near v17 at approximately '
                    '2 mm transverse pitch. Available imagery does not identify the connector series.',
                prior_claim='The R32/R86 stock envelope modeled a 30 × 10 × 1.6 mm rectangle, '
                    'centrally aligned circular holes Ø4.05 at 17.9 mm pitch, and 4.3 mm deep socket barrels.')


def refit(image_path):
    """Fit again from the two actual pixel crops. Reject an unrelated source."""
    import cv2
    from PIL import Image
    from scipy.optimize import least_squares

    if hashlib.sha256(image_path.read_bytes()).hexdigest() != IMAGE_SHA256:
        raise ValueError('The source JPEG must match the published render hash.')
    with Image.open(image_path) as source:
        front = np.asarray(source.crop((1410,1200,1830,1610)).resize((650,635)))
        back = np.asarray(source.crop((990,1260,1555,1545)).resize((790,399))).astype(float)

    def largest_contour(mask):
        curves, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        return max(curves,key=cv2.contourArea)[:,0,:]

    rect = cv2.getPerspectiveTransform(np.float32(SILK),np.float32([[0,-1],[0,1],[1,1],[1,-1]]))
    gray = cv2.cvtColor(front,cv2.COLOR_RGB2GRAY)
    rings = []
    for x,y in [(206,459),(306,390),(401,327)]:
        edge = largest_contour(gray[y-33:y+33,x-26:x+26] > 100)
        rings.append(transform(edge + (x-26,y-33),rect))

    def front_error(p):
        scale_v,scale_u,origin_v,origin_u,radius,skew = p
        errors = []
        # First collar borders the ink rectangle; leave it out of the fit and
        # use it to check the extrapolated pitch. Other two have a clean rim.
        for index,points in enumerate(rings[1:]):
            v = scale_v*(points[:,0]-origin_v)
            u = scale_u*(points[:,1]-origin_u) + skew*v
            errors.extend(np.hypot(v-index*5.08,u)-radius)
        return errors

    sv,su,mv,mu,_,skew = least_squares(front_error,[13,3,.46,0,1,0],
                                         loss='soft_l1',f_scale=.035).x
    fitted_front = np.array([[skew*sv,su,-su*mu-skew*sv*mv],
                             [sv,0,-sv*mv],[0,0,1]]) @ rect
    # The gold inner wall is inside the opening at this face. Treating only
    # the bright background as a hole would measure the displaced far rim.
    r,g,b = back.transpose(2,0,1)
    aperture = (back.mean(2)>85) | ((r-b>12)&(r>49)&(g>43))
    rims = []
    for x0,y0,x1,y1,x,y in [(202,182,335,298,263,241),(638,78,757,188,696,133)]:
        _,labels,_,_ = cv2.connectedComponentsWithStats(aperture[y0:y1,x0:x1].astype('uint8'))
        rims.append(largest_contour(labels == labels[y-y0,x-x0]) + (x0,y0))
    # Keep the near laminate rim and remove the neighbouring silkscreen tick
    # which joins the connector-end hole in the thresholded image.
    rims[0] = rims[0][~((rims[0][:,0]<211)&(rims[0][:,1]<245))]
    initial = np.array([[.245/21,1/21,(-184.8-.245*499.5)/21],
                        [-1/24,0,499.5/24],[0,0,1]])

    def rear_matrix(p):
        return np.array([p[:3],p[3:6],[p[6],p[7],1.]]) @ initial

    def rear_error(p):
        project = rear_matrix(p)
        loc = transform(BACK_ROOTS,project)
        errors = list(((loc-np.array([[0,-5.08],[0,0],[0,5.08]]))*2).ravel())
        for i,rim in enumerate(rims):
            radii = np.linalg.norm(transform(rim[::4],project)-p[8+i*2:10+i*2],axis=1)
            errors.extend((radii-p[12])/3)
        for line in [((200,190),(223,328)),((42,225),(72,364))]:
            coords = transform(line,project)
            errors.append((coords[0,1]-coords[1,1])*.9)
        for line in [((303,165),(720,62)),((327,292),(727,194))]:
            coords = transform(line,project)
            errors.append((coords[0,0]-coords[1,0])*.8)
        return errors

    params = least_squares(rear_error,[1,0,0,0,1,0,0,0,0,9.6,0,-8.2,2.2],
                           loss='soft_l1',f_scale=.05).x
    fitted_back = rear_matrix(params)
    front_check = np.max(abs(transform(FRONT_ROOTS,fitted_front)-transform(FRONT_ROOTS,FRONT)))
    back_check = np.max(abs(transform(BACK_ROOTS,fitted_back)-transform(BACK_ROOTS,BACK)))
    if max(front_check,back_check) > .03:
        raise ValueError(f'Refit disagrees with recorded calibration: {front_check}, {back_check}')
    return dict(front_repeat_delta_mm=round(float(front_check),6),rear_repeat_delta_mm=round(float(back_check),6),
                rear_aperture_diameter_mm=round(float(params[12]*2),3),
                rear_probe_uv_switch_center_relative=params[8:12].reshape(2,2).round(3).tolist(),
                held_out_first_contact_pitch_error_mm=round(abs(transform(FRONT_ROOTS,fitted_front)[0,1]+5.08),3))


if __name__ == '__main__':
    import argparse
    import json
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--refit',type=Path,help='Original, unmodified 2000 px JPEG from the cited distributor')
    args = parser.parse_args()
    print(json.dumps(refit(args.refit) if args.refit else measurements(),indent=2))
