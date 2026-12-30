"""Independent fictional-game planning reference, NOT production engine.
No side effects. Rational arithmetic; results are suggested tuning, not official lore."""
from fractions import Fraction
from math import ceil
from dataclasses import dataclass
from typing import Optional
@dataclass(frozen=True)
class Size:
    speed: Fraction
    prep: int
    dock: int
    launch_energy: int
    energy_per_tile: Fraction
    cooldown: int
SIZES={
    "SMALL":Size(Fraction(3),1,1,2,Fraction(1,9),2),
    "MEDIUM":Size(Fraction(2),2,2,4,Fraction(1,6),3),
    "LARGE":Size(Fraction(3,2),3,3,6,Fraction(1,4),4),
    "MEGA":Size(Fraction(1),4,4,9,Fraction(1,3),5),
}
def quote(distance:int, size:str, exit_distance:Optional[int]=None, terrain_speed=Fraction(1), condition_speed=Fraction(1), energy_penalty=Fraction(1), wait_turns=0):
    if type(distance) is not int or distance<1: raise ValueError("distance must be positive integer")
    if exit_distance is None:exit_distance=distance
    if type(exit_distance) is not int or not 0<=exit_distance<=distance:raise ValueError("invalid exit distance")
    if type(wait_turns) is not int or wait_turns<0:raise ValueError("invalid wait")
    if size not in SIZES:raise ValueError("unknown independent mobile size")
    t,c,e=map(Fraction,(terrain_speed,condition_speed,energy_penalty))
    if not 0<t<=1 or not 0<c<=1 or e<1:raise ValueError("blocked or invalid factor; determine feasibility before quoting")
    a=SIZES[size]; v=a.speed*t*c
    travel=ceil(Fraction(distance)/v)
    # waiting applies before exit conservatively; exact engine timing determines whether a queued dock is after exit.
    return {"size":size,"distance":distance,"prep":a.prep,"travel":travel,"dock":a.dock,"wait":wait_turns,
            "total":a.prep+travel+a.dock+wait_turns,"safeExit":0 if exit_distance==0 else a.prep+ceil(Fraction(exit_distance)/v)+wait_turns,
            "movementEnergy":a.launch_energy+ceil(distance*a.energy_per_tile*e),"cooldown":a.cooldown}
def feasibility(q,*,route_legal,station_legal,station_capacity,energy_available,life_support_reserve,remaining_warn_turns):
    if min(station_capacity,energy_available,life_support_reserve,remaining_warn_turns)<0:raise ValueError("negative input")
    reasons=[]
    if not route_legal:reasons.append("ROUTE_BLOCKED")
    if not station_legal:reasons.append("STATION_UNAUTHORIZED")
    if station_capacity==0:reasons.append("NO_BERTH")
    if energy_available<q["movementEnergy"]+life_support_reserve:reasons.append("ENERGY_INSUFFICIENT")
    return {"dispatchable":not reasons,"risk":"LATE_EXIT" if q["safeExit"]>remaining_warn_turns else "EXIT_IN_TIME","blockers":reasons}
