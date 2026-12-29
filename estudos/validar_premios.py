"""Confere o modelo de popularidade com os prêmios reais de 500 concursos fora do treino.

Uso (precisa do numpy):  python estudos/validar_premios.py megasena|lotofacil|quina
"""
import sys
from pathlib import Path
import numpy as np
m=sys.argv[1]
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
import dados as D,estrategia as E
cfg=D.MODOS[m];N=cfg["ate"];k=cfg["sorteio"];r,p=D.carregar_resultados(m),D.carregar_premios(m)
nn=[n for n,_,_ in E.concursos_normais(r,p,cfg)];te=nn[-500:];tr=set(nn[:-500])
M=E.ModeloPopularidade({n:r[n] for n in tr},{n:p[n] for n in tr},cfg)
rng=np.random.default_rng(3);b=np.array([M.pesos[d] for d in range(1,N+1)]);X=np.zeros((500,N),np.float32)
for i,n in enumerate(te):X[i,np.array(r[n])-1]=1
def tickets(q,imp):
    g=rng.gumbel(size=(q,N)); 
    if imp: g+=-(5/(b.max()-b.min()))*b
    J=np.zeros((q,N),np.float32);np.put_along_axis(J,np.argsort(-g,1)[:,:k],1,1);return J
arr=np.array([p[n]["arrecadado"] for n in te])
def premio(a):
    v=np.array([p[n]["faixas"].get(str(a),[0,0])[1] or np.nan for n in te]);
    return v/np.array([np.nanmedian(v[max(0,i-20):i+21]) for i in range(500)])
Q={"megasena":300000,"quina":150000,"lotofacil":40000}[m]
res={};S={}
for imp in (0,1):
    tot={}
    for _ in range(Q//20000):
        J=tickets(20000,imp);H=J@X.T
        for a in M.calib:
            h=(H==a);w=premio(a) if (a,) not in S else S[(a,)];S[(a,)]=w;ok=~np.isnan(w)
            t=tot.setdefault(a,[0.,0]);c=h.sum(0);t[0]+=(c[ok]*w[ok]).sum();t[1]+=c[ok].sum()
    res[imp]={a:(t[0]/t[1],t[1]) for a,t in tot.items()}
js=[tuple(np.where(j>0)[0]+1) for j in tickets(800,1)]
novo={a:np.mean([M.premios_relativos(j).get(a,np.nan) for j in js]) for a in M.calib}
ns=1/np.exp([sum(M.pesos[d] for d in j) for j in js]);
velho=np.mean(ns)*np.mean(np.exp([sum(b[rng.permutation(N)[:k]]) for _ in range(4000)]))
for a in M.calib: print(m,"faixa",a,"real",round(res[1][a][0]/res[0][a][0],3),"casos",int(res[1][a][1]),"| previsto novo",round(novo[a],3),"| modelo antigo",round(velho,3))
