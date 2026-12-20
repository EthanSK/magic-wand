"""Use the same R114 control for the tilted key, touch travel and hinge tests."""
from design116 import OUT
import check115


if __name__ == '__main__':
    check115.OUT = OUT
    check115.NEW = OUT/'assembly-guide.json'
    check115.run()
