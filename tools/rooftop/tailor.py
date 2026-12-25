"""Fit cloth panels to the fighter's joints. All dimensions are in tenths of a metre."""
from math import sin, cos, pi
import numpy as np


class Tailor:
    def __init__(self, bones, positions, names):
        self.joints = dict(zip([b[0] for b in bones], positions))
        self.weights = {n: np.eye(len(names))[names.index(b)] for n, _, b in bones}
        self.meshes = {}

    def blend(self, a, b, t):
        t = min(1, max(0, t))
        return self.weights[a]*(1-t) + self.weights[b]*t

    def surface(self, name, rows, cols, point, weight, repeat=1):
        mesh = self.meshes.setdefault(name, dict(v=[], vt=[], f=[], w=[], m={}))
        for i in range(rows+1):
            t = i/rows
            for j in range(cols+1):
                u = j/cols
                w = weight(t,u) if callable(weight) else self.weights[weight]
                a = len(mesh['v'])
                mesh['v'].append(point(t,u))
                mesh['vt'].append([u*repeat,1-t*repeat])
                mesh['w'].append(w)
                if i and j:
                    b = a-cols-1
                    mesh['f'].extend([[b-1,b,a],[b-1,a,a-1]])

    def finish(self):
        for mesh in self.meshes.values():
            for k in ('v','vt','f','w'):
                mesh[k] = np.array(mesh[k])
            mesh['ft'] = mesh['f']
        return self.meshes


def trench(bones, positions, names):
    tailor = Tailor(bones,positions,names)
    panel, blend = tailor.surface, tailor.blend
    def spine(y):
        if y < 11: return blend('pelvis','spine2',(y-9.7)/1.3)
        return blend('spine2','chest',(y-11)/.85)
    def bodice(y,a,extra=0):
        ys = [9.65,10.6,11.6,13.3,14,14.38,14.72,14.9]
        r = np.interp(y,ys,[1.48,1.19,1.24,1.54,1.72,1.61,1.09,.61])
        d = np.interp(y,ys,[1.05,.90,.89,.99,.94,.89,.76,.66])
        fold = .045*sin(7*a+.9*y)+.026*cos(13*a-1.4*y)
        return np.array([(r+fold+extra)*sin(a),y,.095+(d+fold+extra)*cos(a)])
    panel('coat',30,56,lambda t,u:bodice(9.65+t*5.25,u*2*pi),
          lambda t,u:spine(9.65+t*5.25),3)
    panel('belt',6,56,lambda t,u:bodice(10.04+t*.46,u*2*pi,.105),
          lambda t,u:spine(10.04+t*.46),3)
    def buckle(t,u):
        a = 2*pi*t
        k = .043*cos(2*pi*u)
        return [(.39+k)*np.sign(cos(a))*abs(cos(a))**.34,
                10.27+(.26+k)*np.sign(sin(a))*abs(sin(a))**.34,1.295+.046*sin(2*pi*u)]
    panel('steel',40,8,buckle,lambda t,u:spine(10.27))
    for side,s in [('L',1),('R',-1)]:
        # Each skirt follows its own thigh at the front. The back stays with the hips.
        def tail(t,u):
            a = s*(.64*t**.6+.60*t+(pi-1.29*t)*u)
            wave = .09*sin(12*a+1.4*t)+.055*sin(23*a-2*t)
            r = 1.48+1.07*t+wave*t
            d = 1.10+1.06*t+wave*t
            return [r*sin(a),10.19-t*(6.33+.39*sin(4*a)-.64*cos(a)),.07+d*cos(a)-.78*t*t]
        def swing(t,u):
            return blend('pelvis','thigh'+side,min(1,t*2.3)*(.16+.56*(1-u)**1.8))
        panel('coat',24,56,tail,swing,4)
        panel('belt',24,3,lambda t,u:np.add(tail(t,.029*u),[s*.025,0,.031]),swing,2)
        def lapel(t,u):
            width = np.interp(t,[0,.64,.69,.73,.93,1],[0,.42,.25,.47,.46,.17])
            y = 11.15+t*3.65+u*.2
            return bodice(y,s*(.035+.39*t+width*u),.055+.125*sin(pi*u)+.08*t)
        panel('lapels',32,9,lapel,lambda t,u:spine(11.15+t*3.65+u*.2))
        for y in [10.92,11.84,12.76]:
            pos = bodice(y,.29*s,.125)
            def stud(t,u):
                r = .099*sin(pi*t)
                return pos+[r*sin(2*pi*u),r*cos(2*pi*u),.08*cos(pi*t)]
            panel('steel',7,12,stud,lambda t,u:spine(y))
        a,b,c = [tailor.joints[n+side] for n in ('arm','fore','hand')]
        def sleeve(t,u,extra=0):
            center = a+(b-a)*2*t if t<.5 else b+(c-b)*(2*t-1)
            # Bury the top of the sleeve in the shoulder seam.
            center[0] -= s*(.12*max(0,1-2*t)+.39*max(0,1-7*t))
            center[1] += .13*max(0,1-6*t)
            angle = 2*pi*u
            r = np.interp(t,[0,.16,.4,.5,.56,.61,.77,.94,1],[.47,.51,.47,.45,.44,.46,.43,.42,.41])
            r += extra+.022*sin(7*angle+19*t)+.029*cos(4*angle-33*t)
            return center+r*np.array([s*.72*sin(angle),.7*sin(angle),cos(angle)])
        def arm(t,u):
            if t<.22: return blend('clav'+side,'arm'+side,t*4+.53)
            if t>.66: return blend('fore'+side,'twist'+side,(t-.66)*4)
            return blend('arm'+side,'fore'+side,(t-.38)*4)
        panel('coat',26,30,sleeve,arm,2)
        panel('belt',5,30,lambda t,u:sleeve(.83+.084*t,u,.058),lambda t,u:arm(.83+.084*t,u))
    return tailor.finish()
