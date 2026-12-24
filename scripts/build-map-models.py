"""Generate placement JSON; runtime applies the matrix to the shared original GLB."""
from pathlib import Path
import json,hashlib,math
import numpy as np,trimesh
from shapely.geometry import shape,MultiPoint
from shapely.ops import transform
from pyproj import Transformer
r=Path(__file__).resolve().parents[1];out=r/'assets/models'
features=json.loads((r/'assets/zurich/footprint.geojson').read_text())['features']
for bid,height,heading in [('277071803',15.048291206359863,-146.9020593946),('33806998',11.2,37.1756)]:
 feature=next(f for f in features if str(f['properties']['building_id'])==bid);g=shape(feature['geometry']);lon,lat=g.centroid.coords[0]
 tf=Transformer.from_crs(4326,3857,always_xy=True);x0,y0=tf.transform(lon,lat);coslat=math.cos(math.radians(lat))
 local=transform(lambda x,y,z=None:((np.asarray(tf.transform(x,y)[0])-x0)*coslat,(np.asarray(tf.transform(x,y)[1])-y0)*coslat),g)
 q=np.array(local.minimum_rotated_rectangle.exterior.coords)[:-1];ed=np.roll(q,-1,axis=0)-q;lens=np.linalg.norm(ed,axis=1);a=ed[lens.argmax()]/lens.max();a3=np.array([a[0],0,-a[1]]);b3=np.array([-a3[2],0,a3[0]])
 geo=np.array(local.exterior.coords);target=np.c_[geo[:,0],np.zeros(len(geo)),-geo[:,1]]
 ua=target@a3;ub=target@b3;target_lengths=np.array([np.ptp(ua),np.ptp(ub)]);target_center=((ua.max()+ua.min())/2)*a3+((ub.max()+ub.min())/2)*b3
 src=out/f'zurich-{bid}-trellis.glb';scene=trimesh.load(src,force='scene',process=False);mesh=scene.to_geometry();v=np.asarray(mesh.vertices)
 mr=np.array(MultiPoint(v[:,[0,2]]).convex_hull.minimum_rotated_rectangle.exterior.coords)[:-1];me=np.roll(mr,-1,axis=0)-mr;ml=np.linalg.norm(me,axis=1);ma=me[ml.argmax()]/ml.max();source_angle=math.atan2(ma[0],ma[1]);target_angle=math.atan2(a3[0],a3[2]);angle=target_angle-source_angle
 candidates=[angle,angle+math.pi];expected=math.radians(heading)
 angle=min(candidates,key=lambda a:abs(math.atan2(math.sin(a-expected),math.cos(a-expected))))
 c,s=math.cos(angle),math.sin(angle);rot=np.array([[c,0,s],[0,1,0],[-s,0,c]])
 vr=v@rot.T;actual_lengths=np.array([np.ptp(vr@a3),np.ptp(vr@b3)]);scales=target_lengths/actual_lengths;sy=height/np.ptp(v[:,1]);stretch=scales[0]*np.outer(a3,a3)+scales[1]*np.outer(b3,b3)+sy*np.diag([0,1,0]);linear=stretch@rot
 vt=v@linear.T;center=((vt@a3).max()+(vt@a3).min())/2*a3+((vt@b3).max()+(vt@b3).min())/2*b3;translation=target_center-center;translation[1]=-vt[:,1].min()+.05
 matrix=np.eye(4);matrix[:3,:3]=linear;matrix[:3,3]=translation;scene.apply_transform(matrix);assert 3 < max(scene.to_geometry().extents[[0,2]]) < 150
 bounds=list(g.bounds);placement={'osm_way_id':bid,'origin':[lon,lat],'bounds':[[bounds[0],bounds[1]],[bounds[2],bounds[3]]],'height_m':height,'height_status':'unverified merged-block proxy' if bid=='277071803' else 'assumed from previous AI proportions; not measured','horizontal_alignment':'Whole mesh oriented-envelope fit to OSM envelope; not a local footprint or facade fit','heading_rule':'Long axis matched to OSM, 180-degree ambiguity resolved from prior image camera; approximate','heading_degrees':math.degrees(angle)%360,'scale_factors':[*scales.tolist(),sy],'source_sha256':hashlib.sha256(src.read_bytes()).hexdigest(),'faces':len(mesh.faces),'model_matrix':matrix.tolist(),'units':'local metres, X east / Y up / Z south','experimental':True,'footprint_license':'ODbL-1.0','footprint_source':f'https://www.openstreetmap.org/way/{bid}'}
 (out/f'zurich-{bid}-map.json').write_text(json.dumps(placement,indent=2));print(bid,'metric extents',scene.to_geometry().extents,'placement JSON only; shared original GLB')
