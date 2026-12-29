"""Algum método prevê o sorteio? Cada um escolhe os números usando só os concursos anteriores.

Uso (precisa do numpy):  python estudos/previsao.py megasena|lotofacil|quina
"""
import sys,json,numpy as np
from math import sqrt
from pathlib import Path
m=sys.argv[1]; N,k,b0={"megasena":(60,6,1),"lotofacil":(25,15,1),"quina":(80,5,1)}[m]
r={int(a):v for a,v in json.load(open(Path(__file__).resolve().parent.parent/f"resultados_{m}.json")).items()}
X=np.zeros((len(r),N),np.float64)
for i,n in enumerate(sorted(r)): X[i,np.array(r[n])-1]=1
T=len(X); C=np.vstack([np.zeros(N),X.cumsum(0)])
rng=np.random.default_rng(1); ini=600
J=rng.random((T,N))*1e-6
gap=np.zeros((T,N)); g=np.zeros(N)
for t in range(T): gap[t]=g; g=np.where(X[t]>0,0,g+1)
def freq(w): return np.array([(C[t]-C[max(0,t-w)])/max(1,min(w,t)) for t in range(T)])
S={"quentes 10":freq(10),"quentes 50":freq(50),"quentes 300":freq(300),"mais sorteados na historia":freq(10**9)}
S["frios 50"]=-S["quentes 50"]; S["mais atrasados"]=gap; S["repetir o ultimo"]=np.vstack([np.zeros(N),X[:-1]])
# transicao: numeros que mais sairam depois dos numeros do ultimo sorteio
M=np.zeros((N,N)); tr=np.zeros((T,N))
for t in range(1,T):
    tr[t]=(X[t-1]@M)/np.maximum(1,C[t]@np.ones(N)); M+=np.outer(X[t-1],X[t])
S["cadeia (Markov)"]=tr
# aprendizado de maquina: regressao logistica sobre atrasos e frequencias, retreinada a cada 200
F=np.stack([S["quentes 10"],S["quentes 50"],S["quentes 300"],S["mais sorteados na historia"],np.minimum(gap,60)/60,(gap>N/k*2)*1.,S["repetir o ultimo"],tr],2)
F=(F-F[ini:].mean((0,1)))/(F[ini:].std((0,1))+1e-9); ml=np.zeros((T,N))
for t0 in range(ini,T,200):
    A=F[100:t0].reshape(-1,F.shape[2]); A=np.c_[np.ones(len(A)),A]; y=X[100:t0].ravel(); w=np.zeros(A.shape[1])
    for _ in range(6):
        p=1/(1+np.exp(-A@w)); H=A.T@(A*(p*(1-p))[:,None])+np.eye(len(w)); w+=np.linalg.solve(H,A.T@(y-p)-w)
    ml[t0:t0+200]=F[t0:t0+200]@w[1:]
S["aprendizado de maquina"]=ml; S["ao acaso"]=np.zeros((T,N))
mu=k*k/N; sd=sqrt(k*(k/N)*(1-k/N)*(N-k)/(N-1)); n=T-ini
print(m,"concursos",n,"teoria",round(mu,3))
for nome,s in S.items():
    e=np.argsort(-(s+J),1)[ini:,:k]; h=np.take_along_axis(X[ini:],e,1).sum(1)
    a,b=h[:n//2].mean(),h[n//2:].mean()
    print(f"  {nome:28s} {h.mean():.3f}  z={(h.mean()-mu)/(sd/sqrt(n)):+.2f}  metades {a:.3f}/{b:.3f}")
