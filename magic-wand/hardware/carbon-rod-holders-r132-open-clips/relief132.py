"""Rebuild the R123 paddle with one changed R120 parameter."""
import design120 as close
import design121 as reinforced
import design123 as fitted

# The guide feels snug but rubs. Keep the flared entry, the same depth
# on thumb lift and the relief following the hinge arc. Keep the oval.
EXTRA = .04


def ease(scene):
    source = close.Scene(close.prior.GUIDE,'pin_hinge').at('cap')
    switch = scene.at('switch')
    crown = close.paddle(source,switch,gap=close.GAP+EXTRA)
    made = fitted.make_paddle(reinforced.paddle(crown,switch))
    assert .8 < scene.at('cap').volume()-made.volume() < 4
    return made
