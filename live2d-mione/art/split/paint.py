# 標籤圖 → 透明圖層；被遮住的地方用鄰近顏色延伸，再補墨線
import numpy as np, cv2, json, os
from scipy import ndimage as nd
if not os.path.exists('cut.npz') or os.path.getmtime('cut.npz')<os.path.getmtime('cut.py'):
    import cut as c_; np.savez('cut.npz',im=c_.im,lab=c_.lab2,hole=c_.hole,L=np.array(json.dumps(c_.L)),bang=np.array(c_.bang,float),capL=np.array(c_.capL,float))
z_=np.load('cut.npz'); im=z_['im']; lab=z_['lab']; hole=z_['hole']; L=json.loads(str(z_['L'])); bang=[tuple(p) for p in z_['bang']]; capL=[tuple(p) for p in z_['capL']]
f=im.astype(np.float32); H,W=lab.shape; from cut_util import mask,mir,M,lum_of; lum=lum_of(f)
U=3072/864; Y,X=np.mgrid[:H,:W]; os.makedirs('parts',exist_ok=True); info={}
E=lambda n:cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*n+1,)*2)
dil=lambda m,n:cv2.dilate(m.astype(np.uint8),E(n))>0
ero=lambda m,n:cv2.erode(m.astype(np.uint8),E(n))>0
blur=lambda m,s:cv2.GaussianBlur(m.astype(np.float32),(0,0),s)
def fill(rgb,known,box=None):
    """拉推金字塔：把已知顏色平滑延伸到未知處"""
    w=known.astype(np.float32); c=rgb*w[...,None]; st=[(c,w)]
    while min(w.shape)>4:
        c=cv2.pyrDown(c); w=cv2.pyrDown(w); st.append((c,w))
    c,w=st[-1]; o=c/np.maximum(w,1e-6)[...,None]
    for c,w in st[-2::-1]:
        o=cv2.resize(o,(w.shape[1],w.shape[0]),interpolation=cv2.INTER_LINEAR); a=np.clip(w*4,0,1)[...,None]
        o=o*(1-a)+a*c/np.maximum(w,1e-6)[...,None]
    return o
# 去背：貼著白底的兩圈像素把白色反算掉
ink=cv2.erode(lum,E(4)); near=dil(hole,3)&~hole
A=np.ones((H,W),np.float32); A[hole]=0; A[near]=np.clip((250-lum[near])/np.maximum(250-ink[near]-12,20),0,1)
yy,xx=np.where(near&(A<.98)); idx=nd.distance_transform_edt(~((A>=.98)),return_distances=False,return_indices=True); C=f.copy(); s=A<.98; C[s]=f[idx[0],idx[1]][s]
from scipy.interpolate import CubicSpline
def curve(pts,n=24):
    p=np.array(pts,np.float64); d=np.r_[0,np.cumsum(np.sqrt(np.hypot(*np.diff(p,axis=0).T))+1e-6)]
    return CubicSpline(d,p)(np.linspace(0,d[-1],len(p)*n)) if len(p)>2 else p[0]+(p[1]-p[0])*np.linspace(0,1,2*n)[:,None]
def aa(poly):
    """四倍取樣的平滑多邊形"""
    p=np.array(poly,np.float64); x0,y0=np.maximum(np.floor(p.min(0))-2,0).astype(int); x1,y1=(np.ceil(p.max(0))+3).astype(int); x1,y1=min(x1,W),min(y1,H)
    m=np.zeros(((y1-y0)*4,(x1-x0)*4),np.uint8); cv2.fillPoly(m,[np.round((p-[x0,y0])*64).astype(np.int32)],255,cv2.LINE_AA,4)
    o=np.zeros((H,W),np.float32); o[y0:y1,x0:x1]=cv2.resize(m,(x1-x0,y1-y0),interpolation=cv2.INTER_AREA)/255.; return o
def line(rgb,pts,w,col,a=1.,t0=.25,t1=.25):
    q=curve(pts); t=np.linspace(0,1,len(q)); d=np.gradient(q,axis=0); d/=np.maximum(np.hypot(*d.T),1e-6)[:,None]; nn=np.c_[-d[:,1],d[:,0]]
    e=lambda v:v*v*(3-2*v); k=w/2*np.maximum(np.full(len(q),.12),np.minimum(e(np.clip(t/t0,0,1)) if t0 else 1,e(np.clip((1-t)/t1,0,1)) if t1 else 1))[:,None]
    m=aa(np.r_[q+nn*k,(q-nn*k)[::-1]])*a; return rgb*(1-m[...,None])+np.array(col,np.float32)*m[...,None],m
def own(*n,inkgrow=4):
    m=np.isin(lab,[L[x] for x in n]); return m|(dil(m,inkgrow)&(lum<95)&~hole) if inkgrow else m
def save(name,rgb,a):
    a=np.clip(a,0,1); n_,c_,st_,_=cv2.connectedComponentsWithStats((a>.04).astype(np.uint8)); small=np.isin(c_,[i for i in range(1,n_) if st_[i][4]<500]); a=np.where(small,0,a); ys,xs=np.where(a>.012); x0,x1,y0,y1=max(xs.min()-4,0),min(xs.max()+5,W),max(ys.min()-4,0),min(ys.max()+5,H)
    a8=(a[y0:y1,x0:x1]*255+.5).astype(np.uint8); a8[a8<3]=0; o=np.dstack([np.clip(rgb[y0:y1,x0:x1],0,255).astype(np.uint8)[...,::-1],a8]); cv2.imwrite(f'parts/{name}.png',o)
    info[name]=dict(x=round(x0/U,3),y=round(y0/U,3),w=round((x1-x0)/U,3),h=round((y1-y0)/U,3)); return rgb,a
def low(m,*up):
    """下層：去掉貼著上層的描線"""
    u=np.isin(lab,[L[x] for x in up]); return m&~(dil(u,8)&(lum<118))&~dil(u,2)
def compose(m,under=None,known=None,shade=None,dark=95,me=(),up=()):
    """m 看得見的部分，under 補畫範圍"""
    k=ero(m if known is None else known,6)&(lum>dark)&~near; g=fill(f,k)
    if shade is not None: g=g*shade[...,None]
    vis=blur(m,.8); vis=np.clip(vis*1.6-.3,0,1)
    rgb=C*vis[...,None]+g*(1-vis[...,None]); a=vis*A
    if up:
        gap=dil(m,13)&np.isin(lab,[L[x] for x in (*me,*up)])&~m; under=gap if under is None else under|gap
    if under is not None: a=np.maximum(a,blur(under|(dil(under,5)&m&~near),1.1))
    return rgb,a
cov=~hole
# 提把鐵絲沿路徑切，手指歸手
pz=lambda p:[(730+x/1.4706,2130+y/1.4706) for x,y in p]
wm=np.zeros((H,W),np.uint8)
for p in ([(197,162),(165,179),(140,205),(120,250),(112,310),(107,360),(93,410),(86,462)],[(343,186),(357,208),(370,250),(374,300),(378,350),(394,400),(398,452)]): cv2.polylines(wm,[np.round(curve(pz(p))*16).astype(np.int32)],False,1,15,cv2.LINE_8,4)
wm=(wm>0)&~((Y<2262)&(X>950)&(X<965)&(f[...,0]>200)); hand=mask(pz([(150,40),(138,190),(150,205),(195,240),(250,239),(262,236),(300,226),(340,219),(356,150),(330,40)]))
zw=(Y>2215)&(Y<2450)&(X>775)&(X<1012); lab[zw&wm&~hole]=L['lantern']; lab[zw&hand&~wm&~hole]=L['armR']; lab[zw&~hand&~wm&(lab==L['armR'])&(X>955)&(Y>2255)]=L['lantern']; wire_=zw&wm&hand
# 後髮
m=own('back',inkgrow=0); ears=mask([(1364,760),(1392,760),(1392,790),(1364,785)])|mask(mir([(1364,760),(1392,760),(1392,790),(1364,785)])); m&=~ears; m|=(lab==L['bangs'])&((X<1300)|(X>1771))&(Y>400); m=low(m,'face','body','jacket','sideR','sideL','armR','armL')
behind=ero(cov,7)&(Y>262)&(Y<1500)&~m; d=nd.distance_transform_edt(~m); behind&=(Y<1230)|(d<70)
dx=np.abs(X-1536); inside=np.clip((235-dx)/110.,0,1)*np.clip((Y-430)/200.,0,1); behind&=(Y<1230)|(d<np.clip((1500-Y)*.22,0,54))
g=fill(f,(ero(m,5)|(ero(lab==L['bangs'],8)&(Y<720)&(np.abs(X-1536)>150)))&(lum>95)&~near)
tint=np.median(f[(lab==L['back'])&(np.abs(X-1536)<150)&(Y>800)&(Y<870)&(lum>100)],0); k=(inside*.92)[...,None]; g=g*(1-k)*.93+tint*k*(1-.12*np.clip((Y-900)/500.,0,1))[...,None]
for x0,x1,x2 in [(1375,1392,1380),(1402,1420,1404),(1440,1452,1446),(1490,1494,1488),(1532,1536,1530)]:
    for q in ([(x0,600),(x1,820),(x2,1180)],mir([(x0,600),(x1,820),(x2,1180)])[::-1]): g,_=line(g,q,3.4,(112,62,88),.55)
rs=np.random.RandomState(4)
for i in range(34):                                                    # 內側的髮絲，轉頭時才看得到
    q0=92+i*7.2; w_=rs.uniform(2,9); up_=rs.uniform(430,620); dn_=rs.uniform(980,1230); c_=((112,58,82),(236,150,128),(196,110,112))[i%3]; q=[(1536+q0,up_),(1536+q0*1.08+rs.uniform(-5,5),(up_+dn_)/2),(1536+q0*1.2+rs.uniform(-8,8),dn_)]
    for z_ in (q,mir(q)): g,_=line(g,z_,w_,c_,.2 if i%3 else .34,.4,.4)
inn=m&(np.abs(X-1536)<176)&(Y>740)&(Y<960); vis=np.where((np.abs(X-1536)<190)&(Y>720)&(Y<980),np.clip(blur(ero(inn,6),6),0,1),np.clip(blur(m,.8)*1.6-.3,0,1)); save('back_hair',C*vis[...,None]+g*(1-vis[...,None]),np.maximum(vis*A,blur(behind|(m&~near),1.1)))
# 身體（脖子、毛衣、腿）
legs=low(own('legs',inkgrow=0),'skirt'); b0=own('body',inkgrow=0); m=low(b0,'bow','sideR','sideL','face','jacket'); m|=b0&(Y>940)&(Y<1034)&(np.abs(X-1536)<118)&~dil(lab==L['bow'],3); rd=(f[...,0]-f[...,1]>52)&(lum>104)&(Y>925)&(Y<1420); m&=~dil(rd,3); neck=mask([(1463,770),(1608,770),(1610,900),(1461,900)])
sw=mask([(1330,1000),(1740,1000),(1745,1700),(1326,1700)])&cov&dil(m|own('bow','sideR','sideL',inkgrow=0),46); lg=mask([(1262,2420),(1500,2420),(1492,2720),(1275,2720)])|mask(mir([(1262,2420),(1500,2420),(1492,2720),(1275,2720)]))
rgb,a=compose(m,sw&~m,me=('body',),up=('bow','sideR','sideL','face','jacket')); r2,a2=compose(legs,lg&cov&~legs,dark=30,me=('legs',),up=('skirt',)); z=Y>2000; rgb=np.where(z[...,None],r2,rgb); a=np.where(z,a2,a); nk=np.median(f[(lab==L['body'])&(Y>890)&(Y<905)&(X>1490)&(X<1580)],0)
n2=neck&((lab!=L['body'])|dil(lab==L['face'],9)); nb=blur(n2,1)[...,None]; rgb=rgb*(1-nb)+nk*nb; a=np.maximum(a,nb[...,0])
for q in ([(1463,768),(1461,830),(1459,880)],[(1608,768),(1610,830),(1612,880)]): 
    r2,_=line(rgb,q,5,(74,28,30)); keep=(Y<868)[...,None]; rgb=np.where(keep,r2,rgb)
for x in (1446,1490,1536,1580,1626):                                   # 領結後面的毛衣直紋
    r2,_=line(rgb,[(x+(1536-x)*.03,1050),(x,1200),(x+(x-1536)*.02,1350)],2.2,(176,140,124),.6); hid=blur((lab==L['bow'])&(Y>1050),1.2)[...,None]; rgb=rgb*(1-hid)+r2*hid
save('body_inner',rgb,a)
# 裙子
m=low(own('skirt',inkgrow=0),'jacket','body'); sk=mask([(1360,1690),(1712,1690),(1800,2000),(1966,2385),(2000,2560),(1070,2560),(1105,2385),(1270,2000)])&cov
rgb,a=compose(m,sk&~m,me=('skirt',),up=('jacket','body')); save('skirt_pleated',rgb,a)
# 外套
m=own('jacket'); m|=dil(m,5)&(lum<118)&~hole&(np.abs(X-1536)<230)&(Y>1060); m&=~own('sideR','sideL','bow','armR','armL',inkgrow=0); m&=~(dil(own('sideR','sideL','bow',inkgrow=0),7)&(lum<100)&(Y>935)&(Y<1345)); under=((dil(m,70)&own('armR','armL',inkgrow=0))|(own('sideR','sideL','bow',inkgrow=0)&(Y>935)&~mask([(1412,890),(1659,890),(1690,1100),(1650,1500),(1420,1500),(1382,1100)])))&ero(cov,6)&(X>1100)&(X<1971); under|=cv2.morphologyEx((m|under).astype(np.uint8),cv2.MORPH_CLOSE,E(16)).astype(bool)&ero(cov,6)&~own('body','bow','skirt',inkgrow=0)
rgb,a=compose(m,under&~m,dark=48,me=('jacket',),up=('sideR','sideL','bow','armR','armL')); jk=ero(lab==L['jacket'],5)&(lum>45); warm=jk&(f[...,0]>f[...,2]+45)&(lum>90); cold=jk&(f[...,2]>f[...,0]+8)&(lum<110)
lk=own('sideR','sideL',inkgrow=0); gw=fill(f,warm); gc=fill(f,cold)
for mm in (lambda p:p,mir):                                           # 側髮底下：深藍布、白滾邊、內裡、抽繩
    tr=curve([(1262,1050),(1284,1080),(1301,1112),(1306,1155),(1300,1200),(1300,1242),(1318,1288),(1352,1334)]); top=curve([(1262,952),(1300,936),(1350,914),(1424,898)])
    rim=[(1424,898),(1419,935),(1407,965),(1392,1015),(1385,1060),(1384,1100),(1392,1210)]
    lin=mask(mm([tuple(p) for p in tr]+[(1400,1330)]+rim[::-1]+[tuple(p) for p in top[::-1]]+[(1232,975),(1236,1010)]))
    zone_=mask(mm([(1180,890),(1440,880),(1440,1000),(1424,1100),(1395,1200),(1385,1360),(1180,1360)])); dia=mask(mm([(1318,1130),(1352,1140),(1366,1182),(1336,1214),(1312,1200)]))
    rt=mask(mm(rim+[(1446,1210),(1446,898)])); keep=m&~dil(lk,13)&~dia&~dil(f[...,0]-f[...,1]>84,5); p_=zone_&~keep&~(rt&~lin)&(lin|(cov&(Y>1050)&(lk|dil(lk,14)|dia))); pb=blur(p_,1.2)
    r2=np.where(blur(lin,1)[...,None]>.5,gw,gc);
    st_=mm([(1300,1262),(1294,1300),(1291,1350)]); r2,_=line(r2,st_,17,(24,20,34),1,0,0); r2,_=line(r2,st_,12,(236,226,226),1,0,0)
    r2,_=line(r2,mm([(1262,1050),(1284,1080),(1301,1112),(1306,1155),(1300,1200),(1300,1242),(1318,1288),(1352,1334)]),21,(24,20,34),1,0,0); r2,_=line(r2,mm([(1262,1050),(1284,1080),(1301,1112),(1306,1155),(1300,1200),(1300,1242),(1318,1288),(1352,1334)]),15,(243,236,234),1,0,0)
    r2,_=line(r2,mm([(1262,952),(1300,936),(1350,914),(1424,898)]),6,(30,20,28),1,0,0)
    r2,_=line(r2,mm(rim[1:]),6,(30,20,28),1,0,0)
    rgb=rgb*(1-pb[...,None])+r2*pb[...,None]; a=np.where(((zone_&(Y<1050)&dil(lin,14)&mask(mm([(1272,870),(1446,860),(1446,1210),(1272,1060)])))|rt)&~keep,blur(lin,.8),np.maximum(a,pb))
    sd=[(1160,1262),(1140,1400),(1130,1600),(1116,1800),(1096,2000),(1068,2196)]; body_=mask(mm([tuple(p) for p in curve(sd)]+[(1200,2196),(1260,1800),(1262,1262)])); ar=own('armR','armL',inkgrow=4)
    q_=dil(ar,8)&~(m&~dil(ar,2))&(Y>1262)&(Y<2196)&(np.abs(X-1536)>250); half=(X<1536) if mm(sd)==sd else (X>=1536); pb=blur(q_&body_&half,1)[...,None]; r3,_=line(gc,mm(sd),6.5,(20,20,34),1,.03,.03); rgb=rgb*(1-pb)+r3*pb
    a=np.where(half&(Y>1262)&(Y<2196)&(ar|~cov|(lab==L['back'])),blur(body_,.8),a)
save('jacket_torso',rgb,a)
# 手臂與提燈
for n,s in(('armR',lambda p:p),('armL',mir)):
    m=own(n,inkgrow=0 if n=='armR' else 4); m|=dil(m,4)&(lum<95)&~hole&~wm
    cap=mask(s([(1135,1205),(1175,1175),(1225,1210),(1262,1320),(1268,1420),(1250,1560),(1205,1700),(1135,1205)]))&cov
    rgb,a=compose(m,(cap&~m)|(wire_ if n=='armR' else cap&~m),dark=48); save('arm_'+n[-1],rgb,a)
m=own('lantern',inkgrow=0); m|=dil(m,4)&(lum<95)&~hole&~hand; a=np.clip(blur(m,.8)*1.6-.3,0,1)*A
glass=mask([(800,2560),(990,2560),(1010,2740),(790,2740)]); save('prop_hand_lantern_R',C,a)
# 領結：帶子＋蝴蝶結、垂下的兩條
m=own('bow'); tail=mask([(1540,1090),(1521,1100),(1514,1120),(1462,1206),(1420,1310),(1490,1370),(1540,1200)]); tail|=mask(mir([(1540,1090),(1521,1100),(1514,1120),(1462,1206),(1420,1310),(1490,1370),(1540,1200)])); tail&=m&(Y>1104)
rgb,a=compose(tail,mask([(1512,1070),(1560,1070),(1562,1099),(1510,1099)])&dil(tail,34),known=lab==L['bow']); save('ribbon_neck',rgb,a)
rgb,a=compose(m&~tail,None,known=lab==L['bow']); save('collar_bow',rgb,a)
# 側髮
for n,s in(('sideR',lambda p:p),('sideL',mir)):
    m=own(n,inkgrow=0); sm=(blur(m,3)>.5).astype(np.uint8); cs,h_=cv2.findContours(sm,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE); a=np.zeros((H,W),np.float32); st=np.zeros((H,W),np.float32); B=4
    x0,y0,x1,y1=1180,460,1900,1360; big=np.zeros(((y1-y0)*B,(x1-x0)*B),np.uint8); bl=big.copy(); ps=[]
    for c in cs:
        if len(c)<60: continue
        p=nd.gaussian_filter1d(c[:,0].astype(float),4.,axis=0,mode='wrap'); ps.append(np.round((p+.5-[x0,y0])*B*16).astype(np.int32))
    cv2.fillPoly(big,ps,255,cv2.LINE_AA,4); cv2.polylines(bl,ps,True,255,int(3.6*B),cv2.LINE_AA,4)
    dn=lambda q:cv2.resize(q,(x1-x0,y1-y0),interpolation=cv2.INTER_AREA)/255.; a[y0:y1,x0:x1]=dn(big); st[y0:y1,x0:x1]=dn(bl)
    root=mask(s([(1282,470),(1344,470),(1350,640),(1364,705),(1376,772),(1330,790),(1290,760),(1272,640)])); kn=ero(m,3)&(lum>105); g=fill(f,kn); ed=blur(~ero(m,7)&dil(m,8)|~m,1.)[...,None]; rgb=C*(1-ed)+g*ed
    st*=np.clip((Y-742)/26.,0,1); ic=np.array([74,28,44],np.float32); rgb=rgb*(1-st[...,None])+ic*st[...,None]; a=np.maximum(np.maximum(a,st),blur(root,1.2))*np.clip((Y-470)/50.,0,1); save('hair_side_'+n[-1],rgb,a)
# 瀏海：下緣用顏色判斷透明度
m=own('bangs',inkgrow=0); pin=dil(lab==L['pin'],4); fr=mask(bang); zone=(Y>478)&(Y<775)&(X>1340)&(X<1724)
A_=[(1353,662),(1361,624),(1377,584),(1387,556)]; B1=[(1388,556),(1390,585),(1398,628)]; B2=[(1398,628),(1400,602),(1402,575),(1414,535),(1440,487)]
C1=[(1445,485),(1452,522),(1461,566),(1477,602),(1501,639),(1514,651)]; C2=[(1514,651),(1499,628),(1486,598),(1480,570)]; D1=[(1484,570),(1499,597),(1521,622),(1540,642),(1554,656)]; D2=[(1554,656),(1541,637),(1530,622)]
E1=[(1530,622),(1546,634),(1565,644),(1584,648)]; E2=[(1584,648),(1575,626),(1571,600),(1571,575)]; F1=[(1573,570),(1582,592),(1597,618),(1610,629)]; F2=[(1610,629),(1598,605),(1591,570),(1590,500)]
G1=[(1592,497),(1609,528),(1631,568),(1649,600),(1662,622)]; G2=[(1662,622),(1655,604),(1650,585)]; H1=[(1650,585),(1660,605),(1677,628)]; H2=[(1677,628),(1666,606),(1656,580)]; I1=[(1656,580),(1682,614),(1716,641)]
T1=[(1418,765),(1396,752),(1376,722),(1361,692),(1353,662)]; T2=[(1716,641),(1712,676),(1699,714),(1682,743),(1653,763)]
seg=[A_,B1,B2,C1,C2,D1,D2,E1,E2,F1,F2,G1,G2,H1,H2,I1]; low_=np.concatenate([curve(q) for q in [T1]+seg+[T2]])
right=[(1690,750),(1705,738),(1695,769),(1712,765),(1745,747),(1772,725),(1793,690),(1807,640),(1810,560),(1809,508),(1880,500),(1870,300)]
cut=aa(np.r_[np.array(capL[:-1],float),low_,np.array(right,float)])
brow=mask([(1366,560),(1400,556),(1484,554),(1492,582),(1400,588),(1366,600)])|mask([(1584,554),(1660,554),(1706,572),(1706,596),(1650,584),(1584,580)])
inn=cut>.99; edge=inn&~ero(inn,9)&zone; pinz=pin&fr; bad=(edge|brow|pinz)&dil(fr,14)
kn=ero(lab==L['bangs'],2)&inn&~dil(bad,1)&(lum>118)&(f[...,1]<200); g=fill(f,kn); bb=blur(bad,1)[...,None]; c3=np.where((A<.98)[...,None],C,f); c3=np.where(dil(~inn,2)[...,None]&zone[...,None],g,c3*(1-bb)+g*bb)
ink_=(86,30,38)
for q in ([(1398,480),(1391,515),(1388,556)],[(1469,480),(1473,520),(1480,570)],[(1560,480),(1566,530),(1571,575)],[(1566,540),(1573,570)],[(1623,480),(1636,530),(1650,585)],[(1637,522),(1656,580)],[(1693,480),(1706,535),(1715,590),(1716,641)],[(1360,480),(1350,540),(1345,600),(1348,640),(1353,662)]): c3,_=line(c3,q,4.4,ink_,.95,.35,.15)
for q in seg+[T1,T2]: c3,_=line(c3,q,6.6,ink_,1,.22 if q not in (T1,) else .35,.22)
for mm in (lambda p:p,mir):
    for q in ([(1296,722),(1330,748),(1362,766),(1382,769)],[(1366,739),(1396,756),(1418,765)]): c3,_=line(c3,mm(q),5.6,ink_)
al=np.where(zone&(X>1343)&(X<1722),cut,np.clip(blur(m|pinz,.8)*1.6-.3,0,1)*A)
# 頭側外緣收成一束往內彎的髮尾，轉頭時輪廓才完整
sidef=np.clip(blur(mask(bang),9)*2.2-.9,0,1); tipc=curve([(1797,432),(1809,490),(1812,550),(1806,620),(1794,680),(1777,728)]); tip=np.zeros((H,W),np.float32)
for mm in (lambda p:p,mir): tip=np.maximum(tip,aa(mm([tuple(p) for p in tipc]+[(1738,728),(1738,432)])))
zz=((X<1330)|(X>1742))&(Y>470); hv=np.clip(blur(own('bangs','back','sideR','sideL','pin',inkgrow=0),.8)*1.6-.3,0,1)*A; al=np.where(zz,np.maximum(np.minimum(al,sidef)*((X>1262)&(X<1809)),tip*hv),al)
for mm in (lambda p:p,mir): c3,_=line(c3,mm([(1809,490),(1812,550),(1806,620),(1794,680),(1777,728)]),4.6,ink_,.9,.35,.12)
save('hair_bangs',c3,al)
m=own('pin',inkgrow=2); save('hairpin',C,np.clip(blur(m,.8)*1.6-.3,0,1)*A)
# 臉底：拿掉五官與頭髮，補回乾淨的皮膚
jr=[(1536,372),(1610,384),(1676,430),(1716,505),(1728,590),(1724,660),(1714,712),(1704,741),(1688,782),(1652,829),(1602,867),(1562,890),(1536,899)]
from scipy.interpolate import CubicSpline
q=CubicSpline(np.arange(len(jr)),np.array(jr,float))(np.linspace(0,len(jr)-1,400)); poly=[tuple(p) for p in q]+[(M-1-x,y) for x,y in q[::-1]]; fm=mask(poly)
feat=np.zeros((H,W),bool)
for p in ([(1345,555),(1500,555),(1500,715),(1345,715)],[(1572,555),(1726,555),(1726,715),(1572,715)],[(1520,725),(1548,725),(1548,765),(1520,765)],[(1480,788),(1592,788),(1592,822),(1480,822)],[(1340,690),(1385,700),(1428,752),(1428,776),(1396,776),(1376,752)],[(1730,690),(1686,700),(1643,752),(1650,786),(1682,786),(1700,752)]): feat|=mask(p)
kn=ero(lab==L['face'],7)&~feat&(lum>205); g=fill(f,kn); g=cv2.GaussianBlur(g,(0,0),5); real=blur(ero(lab==L['face'],5)&~dil(feat,8)&(Y>700)&~dil(al>.02,6),5)[...,None]; rgb=g*(1-real)+C*real
jaw=[(1724,660),(1714,712),(1704,741),(1688,782),(1652,829),(1602,867),(1562,890),(1536,900)]; jl=jaw+[(M-1-x,y) for x,y in jaw[-2::-1]]
rgb,_=line(rgb,jl,7.5,(70,24,30),1,.2,.2)
save('face_base',rgb,aa(poly))
json.dump(info,open('parts/info.json','w'),indent=1); print(len(info),'層')
