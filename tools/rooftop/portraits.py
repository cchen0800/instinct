"""The cloud portrait and the violet silhouette share a cloth pattern, cut to different lengths."""
from math import sin, cos, pi
import numpy as np
from PIL import Image
from tailor import Tailor


def dress(parts, bones, positions, names, src, out, model):
    cloud = model == 'cirrus'
    tailor = Tailor(bones, positions, names)
    joints, blend = tailor.joints, tailor.blend
    skin = parts['skin']
    v = skin['v']
    x, y, z = v.T
    def cut(mask):
        sel = mask[skin['f']].any(1)
        return dict(skin, f=skin['f'][sel], ft=skin['ft'][sel])
    result = dict(hiddenFace=cut(y>15), hiddenEyes=parts['eyes'])
    if cloud:
        visible = cut((abs(x)>3.52) | (y<1.6) | ((y<5.1) & (y>3.32)))
        visible['m'] = {}
        visible['v'] = v.copy()
        # Taper the ends into the ribbons so there is no flat cut at the ankle.
        v2 = visible['v']
        taper = np.interp(y,[1.06,1.72,3.24,3.96],[1,.05,.05,1])
        legs = y<4
        mid = np.sign(x)*(1.98-.1*(y-.9))
        v2[legs,0] = (mid+(x-mid)*taper)[legs]
        v2[legs,2] = (.17+(z-.17)*taper)[legs]
        visible['v'][:,1] -= y[visible['f']].min()*np.clip(1-y/4,0,1)
        result['skin'] = visible
        image = Image.open(f'{src}/skin/young_lightskinned_male_diffuse.png')
        image.convert('RGB').resize((2048,2048),Image.LANCZOS).save(f'{out}/cirrus-skin.webp',quality=91)
    else:
        result['boots'] = parts['shoes']
        gloves = cut(abs(x)>4.58)
        gloves['m'] = {}
        result['gloves'] = gloves

    def surface(name, rows, cols, point, weight, repeat=1):
        binding = (lambda t,u:weight(t)) if callable(weight) else weight
        tailor.surface(name,rows,cols,point,binding,repeat)

    def band(name, profile, weight, folds=0, repeat=1, tilt=0):
        def point(t, u):
            x, y, z, r, d = profile[round(t*(len(profile)-1))]
            a = 2*pi*u
            k = 1 + folds*(.05*sin(9*a+3*t)+.022*sin(17*a-6*t)+.04*sin(5*a-7*t))
            return [x+r*k*sin(a), y+tilt*sin(a)+folds*.07*cos(4*a+8*t), z+d*k*cos(a)]
        surface(name, len(profile)-1, 52, point, weight, repeat)

    def torso(t):
        return blend('pelvis','spine2',t*3) if t < .34 else blend('spine2','chest',(t-.34)*4)

    def wrap(name, profile, weight, *args):
        band(name, [(0,y,.12,r,d) for y,r,d in profile], weight, *args)

    wrap('trousers', [(8.45,1.7,.75),(8.95,2.06,1.2),(9.6,2.15,1.28),(10.4,1.76,1.09)], 'pelvis', .7, 3)
    wrap('linen', [(10.1,1.66,1.12),(10.5,1.78,1.19),(10.75,2.08,1.39),
        (10.99,2.15,1.38),(11.08,2,1.31),(11.33,2.08,1.36),(11.56,2,1.35),
        (12.15,2.08,1.36),(12.9,2.36,1.46),(13.65,2.55,1.5),(14.12,2.58,1.31),
        (14.42,2.32,1.13),(14.66,1.68,.93),(14.94,.76,.72)],torso,.85,4)
    if cloud:
        wrap('leather', [(9.7,2.05,1.31),(9.9,2.09,1.38),(10.34,1.92,1.31),(10.51,1.82,1.24)],'pelvis',.4,2,.15)
        wrap('sash', [(9.83,2.07,1.42),(10.06,2.13,1.49),(10.21,2.07,1.42)],'pelvis',.35,2,-.14)
        wrap('linen',[(14.66,1,.84),(15.08,.65,.65),(15.11,.63,.58)],'neck')
    else:
        wrap('linen',[(14.36,1.65,1.04),(14.92,1.1,.93),(15.56,.66,.66)],'neck')
        wrap('linen',[(10.2,1.84,1.21),(10.97,2.32,1.53),(12.42,2.54,1.48),
             (13.7,2.86,1.48),(14.33,2.61,1.39),(15.47,.8,.78)],torso,.35,3)
    for side, sign in [('L',1),('R',-1)]:
        leg, shin = 'thigh'+side, 'shin'+side
        profile = [(3.84,.7),(3.91,.83),(4.18,.86),(4.22,1.11),(4.38,1.34),
                   (4.67,1.39),(4.88,1.21),(5.09,1.29),(5.37,1.13),(5.68,1.31),
                   (6.35,1.32),(7.55,1.36),(8.55,1.31),(9.32,1.17),(9.93,.91)]
        if not cloud:
            profile = [(.13,1.46),(.24,1.59),(.67,1.72),(1.51,1.69),(2.8,1.76),
                       (4.1,1.74),(5.2,1.59),(6.6,1.54),(8.2,1.47),(9.4,1.25),(10.5,.94)]
        def leg_weight(t):
            y = profile[round(t*(len(profile)-1))][0]
            return blend(shin,leg,(y-4.57)/1.6) if y<8 else blend(leg,'pelvis',(y-8)/1.82)
        band('trousers', [(sign*(1.46-.1*(y-5.3)),y,.23-.06*(y-5),r,r*1.06)
                           for y,r in profile], leg_weight,1,3)
        a,b,c = [joints[n+side] for n in ('arm','fore','hand')]
        def sleeve(t,u):
            q = t*(1.52 if cloud else 2.09)
            center = a+(b-a)*q if q<1 else b+(c-b)*(q-1)
            angle = 2*pi*u
            radius = np.interp(t,[0,.18,.5,.64,.78,.86,.92,.94,1],[.63,1,1.07,1.13,1.01,1.17,1.24,1.16,1.17])
            if not cloud: radius *= 1.04+.21*t
            r = radius*(1+.065*sin(8*angle+t*4)+.04*sin(5*angle-9*t)+.04*sin(28*t+3*angle))
            return center + r*np.array([sign*.73*sin(angle),.67*sin(angle)-.16*t,cos(angle)])
        def arm_weight(t):
            if not cloud: t *= 1.37
            return blend('clav'+side,'arm'+side,t*4+.25) if t<.4 else blend('arm'+side,'fore'+side,(t-.47)*2.72)
        surface('linen' if cloud else 'sleeves',24,40,sleeve,arm_weight,2)
        if cloud:
            def ribbon(t,u):
                a = .19+t*1.08
                return [sign*(2.16*sin(a)+.45*(u-.5)),10.18-1.41*t+.45*t*t+.23*u,
                        1.62*cos(a)+.12*sin(8*t)+.22*u]
            surface('sash',18,6,ribbon,'pelvis')
            # The ribbons narrow into pink wisps in the gap above each foot.
            for i in range(7):
                def wisp(t,u):
                    a = 2*pi*(i/7+.52*t)+.32*sin(t*8+i)
                    r = .15+.32*t+.14*sin(i+10*t)+.12*cos(u*pi)
                    return [sign*(1.91-.36*t)+r*cos(a),1.23+2.87*t,
                            .18+r*sin(a)+(u-.5)*(.06+.18*sin(t*pi)**2)]
                surface('mist',22,3,wisp,'shin'+side)
    def oval(name, center, radii, bone, seed, rough, detail=16):
        def point(t,u):
            a = u*2*pi
            b = pi*(t-.5)
            d = np.array([sin(a)*cos(b),sin(b),cos(a)*cos(b)])
            k = 1+rough*(.6*sin(d[0]*7+seed)*cos(d[2]*9)+.4*cos(d[1]*13+seed)*sin(d[2]*6))
            return center+d*radii*k
        surface(name,detail,detail*2,point,bone)
    if cloud:
        oval('sash',[0,10.02,1.61],[.44,.29,.28],'pelvis',1,.18,9)
        # Asymmetric banks of cloud rising above a pink underside.
        lobes = [(0,16.7,.22,1.37,1.19,1.69),(-.26,17.66,.04,1.17,1.12,1.35),
                 (.48,17.19,-1.04,.82,.86,1.26),(-.33,16.7,1.42,.84,.78,.87),
                 (-.93,16.64,.2,.74,.81,.97),(.93,16.7,.76,.74,.81,.95),
                 (-.21,16.03,.06,1.08,.55,1.37),(-.74,17.63,-1.08,.66,.83,.93)]
        for i,(a,b,c,r,h,d) in enumerate(lobes):
            oval('cloud',[a,b,c],[r,h,d],'head',i,.135,21)
        for i in range(4):
            def thread(t,u):
                a = i*pi/2+t*4
                r = .2+.53*t+.17*sin(8*t+i)
                return [r*sin(a)+.14*u,14.97+1.24*t,.33+r*cos(a)+.12*u]
            surface('mist',12,2,thread,'head')
        rng = np.random.default_rng(27)
        for i in range(18):
            a = rng.uniform(0,2*pi)
            r = rng.uniform(.16,.46)
            oval('cloud',[1.35*sin(a),rng.uniform(16.22,17.85),1.82*cos(a)],
                 [r,r*.92,r*1.47],'head',i,.13,9)
        for i in range(22):
            a = rng.uniform(0,2*pi)
            oval('mist',[1.54*sin(a),rng.uniform(15.23,17.5),2.06*cos(a)],
                 [.049,.08,.17],'head',i,.27,5)
    else:
        # A smooth, angular mask with a narrow chin and no visible features.
        profile = [(15.27,.06,.08,.92),(15.36,.28,.46,.76),(15.86,.7,.83,.49),
                   (16.66,.82,.97,.43),(17.16,.73,.89,.39),(17.43,.53,.69,.35),(17.54,.03,.05,.34)]
        from scipy.interpolate import PchipInterpolator
        h,r,d,z = np.array(profile).T
        shape = PchipInterpolator(h,np.stack([z,r,d],1))
        band('mask',[(0,y,*shape(y)) for y in np.linspace(h.min(),h.max(),26)],'head')
    # Round the mask and keep a narrow point at the chin.
    result.update(tailor.finish())
    return result
