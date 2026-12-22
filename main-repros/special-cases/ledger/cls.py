import sys; sys.path.insert(0,'/tmp/claude-0/led'); from spec import SPEC
T=['L_stagedReaders','V_park','V_adopt','V_holdStaging','V_restart','V_keepReaders','L_served','V_observeFlight','V_holdWork','L_walk','V_attachWaits','L_laneWait','L_marked','L_markedBlocks','L_endLanesKept','L_heldCreator']
U=['V_ahead','L_entered','L_heldLeafRerun','L_leafVerdictStaging','L_leftShown','L_revealing','L_dissolve5412','L_bornInLane','V_staleOnHeldLane','V_renderHeld','V_probeGen','V_askedIn','L_storeDeriveLeave']
D=['L_link']
S=['L_heldMount','L_mountAhead','L_verdictLaneBlocks','L_mergeOtherHold','G_readFrom','G_provenance','G_corrections','G_echo','G_heldLane','G_noHoldOpens','G_reguessWait','V_stageMark','V_revert','V_heldBeneath','V_quietPending']
C={'C_tested':T,'C_untested':U,'C_link':D,'C_gone':T+U+D,'C_still':S}
if __name__=='__main__':
    n,src=sys.argv[1:3]; seen=set()
    for m in C[n]:
        for f,o,w in SPEC[m]:
            if (f,o) in seen: continue
            seen.add((f,o)); p=f"{src}/{f}"; s=open(p).read(); k=s.count(o)
            if k!=1: print('MISS',m,k,o[:60],file=sys.stderr); continue
            open(p,'w').write(s.replace(o,w))
