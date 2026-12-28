"""Work written in steps: where something has to be fetched or a network has to answer, it stops with `yield`, saying what it needs, and
goes on with the answer. So the same code runs on a computer, which waits for each answer, and in the browser, which must not wait."""
import numpy as np


def follow(steps, answer):
    """Goes through the work, has what it asks for answered by `answer`, and returns its result."""
    given, trouble = None, None
    try:
        while True:
            asked = steps.throw(trouble) if trouble else steps.send(given)
            given = trouble = None
            try:
                given = answer(*asked)
            except Exception as e:
                trouble = e
    except StopIteration as end:
        return end.value


async def follow_async(steps, answer):
    """The same, with answers that take their time."""
    given, trouble = None, None
    try:
        while True:
            asked = steps.throw(trouble) if trouble else steps.send(given)
            given = trouble = None
            try:
                given = await answer(*asked)
            except Exception as e:
                trouble = e
    except StopIteration as end:
        return end.value


def turned(windows, k, mirrored):
    """The same pieces of ground in another of their 8 positions."""
    return np.ascontiguousarray(np.rot90(windows[..., ::-1] if mirrored else windows, k, (2, 3)))
