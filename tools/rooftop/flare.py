"""Make a fitted black suit and a continuous, featureless head rising into fire."""
import numpy as np
from math import sin, cos, pi
from scipy.interpolate import PchipInterpolator


def dress(parts, bones, positions, names, src, out):
    body = parts['skin']
    y = body['v'][:, 1]
    # The original expressions still run beneath the smooth surface.
    face = y[body['f']].min(1) > 15.05
    def cut(mask):
        return dict(body, f=body['f'][mask], ft=body['ft'][mask])
    result = dict(hiddenFace=cut(face), hiddenEyes=parts['eyes'])
    # Keep the underlayer at the neck, hands and legs, inside the cuffs and boots.
    limb = (y < 10.24) | (abs(body['v'][:,0]) > 4.84) | ((y > 14.58) & (abs(body['v'][:,0]) < .73))
    suit = cut(~face & limb[body['f']].any(1) & (y[body['f']].max(1) > 1.32))
    suit['m'] = {}
    # Keep the sole rigid through deep ankle bends. Only the boot shaft follows the shin.
    boots = result['boots'] = parts['shoes']
    boots['w'] = np.zeros_like(boots['w'])
    for sign, side in [(1,'L'),(-1,'R')]:
        mask = boots['v'][:,0]*sign > 0
        ankle = np.clip((boots['v'][mask,1]-.76)/.62,0,1)
        boots['w'][mask,names.index('foot.'+side)] = 1-ankle
        boots['w'][mask,names.index('lowerleg01.'+side)] = ankle
    # Taper each leg around its own centre. Leave the boot opening and wrists in place.
    v = suit['v'] = suit['v'].copy()
    leg = (y < 10.7) & (abs(v[:,0]) < 3.6)
    centre = np.sign(v[:,0])*np.interp(y,[1,5.34,9.53],[1.98,1.46,1.086])
    taper = np.interp(y,[1.35,2.5,5.3,8.6,10.24],[1,.77,.81,.68,.72])
    v[leg,0] = (centre+(v[:,0]-centre)*taper)[leg]
    v[leg,2] = (.1+(v[:,2]-.1)*taper)[leg]
    result['suit'] = suit

    def shell(name, bone, profile, rows=32, cols=56):
        h,r,d,z = np.array(profile).T
        shape = PchipInterpolator(h,np.stack([r,d,z],1))
        points, uv, faces = [], [], []
        for i,y in enumerate(np.linspace(h.min(),h.max(),rows+1)):
            rx,rz,center = shape(y)
            for j in range(cols):
                a = j*2*pi/cols
                k = len(points)
                points.append([rx*sin(a),y,center+rz*cos(a)])
                uv.append([j/cols,i/rows])
                if i:
                    b = k-cols
                    c = k-1 if j else k+cols-1
                    faces.extend([[c-cols,b,k],[c-cols,k,c]])
        w = np.zeros((len(points),len(names)))
        w[:,names.index(bone)] = 1
        result[name] = dict(v=np.array(points), vt=np.array(uv), f=np.array(faces),
                            ft=np.array(faces), w=w, m={})

    shell('collar','neck01',[(14.30,.92,.73,.09),(14.56,.86,.78,.1),
          (14.84,.82,.78,.16),(15.17,.79,.74,.26),(15.23,.835,.78,.26),
          (15.31,.83,.78,.26),(15.36,.76,.73,.26),(15.4,.4,.45,.3)])
    shell('throat','neck01',[(15.28,.62,.57,.3),(15.99,.55,.54,.37)])
    # The chin, brow and base of the fire share one surface.
    shell('flame','head',[(15.44,.015,.02,1.16),(15.51,.31,.38,1.06),
          (15.69,.55,.69,.81),(15.97,.716,.905,.59),(16.25,.82,1.055,.47),
          (16.57,.89,1.115,.46),(16.98,.96,1.13,.41),(17.4,1.01,1.26,.24),
          (17.92,1.05,1.23,-.03),(18.33,.93,1.03,-.29),(18.67,.49,.61,-.54),
          (18.86,.014,.017,-.62)],64,80)
    for name, side in [('earL',1),('earR',-1)]:
        shell(name,'head',[(16.12,.01,.012,.22),(16.23,.09,.13,.18),
              (16.54,.14,.19,.095),(16.76,.084,.125,.065),(16.80,.01,.01,.07)],20,24)
        v = result[name]['v']
        v[:,0] = side*(.866+.17*(v[:,1]-16.34))+v[:,0]
    from tailor import trench
    result.update(trench(bones, positions, names))
    return result
