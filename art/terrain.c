#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#define N 1024
static float h[N*N];
static unsigned rs=1; static float R(){rs^=rs<<13;rs^=rs>>17;rs^=rs<<5;return (rs&0xffffff)/16777216.f;}
static float hash(int x,int y,int s){unsigned n=x*374761393u+y*668265263u+s*1274126177u;n=(n^(n>>13))*1274126177u;return ((n^(n>>16))&0xffffff)/16777216.f;}
static float vn(float x,float y,int s){int xi=floorf(x),yi=floorf(y);float a=x-xi,b=y-yi;a=a*a*a*(a*(a*6-15)+10);b=b*b*b*(b*(b*6-15)+10);
 float p=hash(xi,yi,s),q=hash(xi+1,yi,s),r=hash(xi,yi+1,s),t=hash(xi+1,yi+1,s);return (p+(q-p)*a)+((r+(t-r)*a)-(p+(q-p)*a))*b;}
static float fbm(float x,float y,int o,int s){float a=.5,v=0;for(int i=0;i<o;i++){v+=a*vn(x,y,s+i);float nx=x*1.6-y*1.2,ny=x*1.2+y*1.6;x=nx;y=ny;a*=.5;}return v;}
static float ridge(float x,float y,int o,int s){float a=.5,v=0,w=1;for(int i=0;i<o;i++){float n=1-fabsf(2*vn(x,y,s+i)-1);n*=n;n*=w;w=n*1.8;if(w>1)w=1;v+=a*n;float nx=x*1.6-y*1.2,ny=x*1.2+y*1.6;x=nx;y=ny;a*=.5;}return v;}
int main(int c,char**v){const int s_=atoi(v[2])+300;int mode=atoi(v[1]);rs=atoi(v[2]);int sd=atoi(v[2]);int drops=atoi(v[3]);
 for(int j=0;j<N;j++)for(int i=0;i<N;i++){float x=i/(float)N,y=j/(float)N;float wx=fbm(x*3,y*3,4,50+sd)-.5,wy=fbm(x*3+9,y*3+4,4,60+sd)-.5;
  float r=ridge(x*3.2+wx*1.1,y*3.2+wy*1.1,8,sd);float e;
  if(mode==0){float env=expf(-powf((y-.52)/.26,2))*(.55+.75*fbm(x*2.6,1.7,3,77+sd));e=env*(.35+.9*r);}
  else{ // summit the ridges spread out from
   float dx=x-.5+wx*.10,dy=y-.56+wy*.10,d=hypotf(dx,dy),th=atan2f(dy,dx);
   float pk=1-d/.50;if(pk<0)pk=0;
   float ar=0,am=.5;float cx=cosf(th),sy=sinf(th);for(int o=0;o<4;o++){float fr=1.6*(1<<o);float n=1-fabsf(2*vn(cx*fr+20+d*2.2*(o+1),sy*fr+20+d*1.1,s_+o)-1);ar+=am*n*n;am*=.5;}
   float body=powf(pk,1.35)*(.62+.62*ar*(.35+.65*fminf(1,d/.16)))+.05*expf(-d*d/.0009);
   float d2=hypotf(x-.24,y-.62),p2=fmaxf(0,1-d2/.30),d3=hypotf(x-.79,y-.60),p3=fmaxf(0,1-d3/.28);
   float side=fmaxf(powf(p2,1.3)*.52,powf(p3,1.3)*.44)*(.55+.75*r);
   e=fmaxf(body,side)*(.86+.26*r)+.07*r*pk+.045*r;}
  h[j*N+i]=e;}
 // droplet erosion
 int rad=3;
 for(int k=0;k<drops;k++){float x=R()*(N-3)+1,y=R()*(N-3)+1,dx=0,dy=0,sp=1,wa=1,se=0;
  for(int l=0;l<48;l++){int xi=x,yi=y;if(xi<1||yi<1||xi>=N-2||yi>=N-2)break;float u=x-xi,w=y-yi;float*p=&h[yi*N+xi];float a=p[0],b=p[1],cc=p[N],d=p[N+1];
   float gx=(b-a)*(1-w)+(d-cc)*w,gy=(cc-a)*(1-u)+(d-b)*u,H=a*(1-u)*(1-w)+b*u*(1-w)+cc*(1-u)*w+d*u*w;
   dx=dx*.08-gx*.92;dy=dy*.08-gy*.92;float L=hypotf(dx,dy);if(L<1e-9)break;dx/=L;dy/=L;float nx=x+dx,ny=y+dy;int ai=nx,bi=ny;if(ai<1||bi<1||ai>=N-2||bi>=N-2)break;
   float uu=nx-ai,ww=ny-bi;float*q=&h[bi*N+ai];float H2=q[0]*(1-uu)*(1-ww)+q[1]*uu*(1-ww)+q[N]*(1-uu)*ww+q[N+1]*uu*ww;float dh=H2-H;
   float cap=fmaxf(-dh,.00004f)*sp*wa*5;
   if(se>cap||dh>0){float dep=dh>0?fminf(dh,se):(se-cap)*.25f;se-=dep;p[0]+=dep*(1-u)*(1-w);p[1]+=dep*u*(1-w);p[N]+=dep*(1-u)*w;p[N+1]+=dep*u*w;}
   else{float er=fminf((cap-se)*.28f,-dh);float s=0;for(int m=-rad;m<=rad;m++)for(int n=-rad;n<=rad;n++){float g=rad-hypotf(m,n);if(g>0)s+=g;}
    for(int m=-rad;m<=rad;m++)for(int n=-rad;n<=rad;n++){float g=rad-hypotf(m,n);int X=xi+n,Y=yi+m;if(g>0&&X>=0&&Y>=0&&X<N&&Y<N)h[Y*N+X]-=er*g/s;}se+=er;}
   sp=sqrtf(fmaxf(0,sp*sp-dh*4));wa*=.985;x=nx;y=ny;}}
 fwrite(h,4,N*N,stdout);}
