import os
import argparse
import time
import numpy as np
from PIL import Image
from pycoral.adapters import classify
from pycoral.adapters import common
from pycoral.utils.dataset import read_label_file
from pycoral.utils.edgetpu import make_interpreter

def main() :
    parser = argparse.ArgumentParser(
        formatter_class=argparse.ArgumentDefaultsHelpFormatter)
    parser.add_argument(
        '-m', '--model', required=True, help='File path of .tflite file.')
    parser.add_argument(
        '-i', '--input',  required=True, help='Image path.') # input test_data/
    parser.add_argument(
        '-l', '--labels', help='File path of labels file.')
    parser.add_argument(
        '-k', '--top_k', type=int, default=1,
        help='Max number of classification results')
    parser.add_argument(
        '-t', '--threshold', type=float, default=0.0,
        help='Classification score threshold')
    parser.add_argument(
        '-c', '--count', type=int, default=1,
        help='Number of times to run inference')
    parser.add_argument(
        '-a', '--input_mean', type=float, default=128.0,
        help='Mean value for input normalization')
    parser.add_argument(
        '-s', '--input_std', type=float, default=128.0,
        help='STD value for input normalization')
    args = parser.parse_args()

    labels = read_label_file(args.labels) if args.labels else {}

    print(args.model)
    interpreter = make_interpreter(args.model)
    interpreter.allocate_tensors()

    # Model must be uint8 quantized
    if common.input_details(interpreter, 'dtype') != np.uint8 :
        raise ValueError('Only support uint8 input type.')

    size = common.input_size(interpreter)
    params = common.input_details(interpreter, 'quantization_parameters')
    scale = params['scales']
    zero_point = params['zero_points']
    mean = args.input_mean
    std = args.input_std

    image_name = os.listdir(args.input)  # image name
    image_filter = list(filter(lambda x: x.find('.JPEG') != -1, image_name))  # image format filtering

    
    print("Note : The first inference on Edge TPU is slow because it includes")
    print("loading the model into Edge TPU memeory.")

    f = open("./mobilenet_data.csv","w")
    f.write("ImageName,class,score,inference_time\n")
    i=1
    for img in image_name:

        image = Image.open(args.input + img).convert('RGB').resize(size, Image.ANTIALIAS)

        if abs(scale * std - 1) < 1e-5 and abs(mean - zero_point) < 1e-5:
            # Input data does not require preprocessing.
            common.set_input(interpreter, image)
        else:
            # Input data requires preprocessing
            normalized_input = (np.asarray(image) - mean) / (std * scale) + zero_point
            np.clip(normalized_input, 0, 255, out=normalized_input)
            common.set_input(interpreter, normalized_input.astype(np.uint8))

        print('----INFERENCE TIME AND RESULTS----')
        start = time.perf_counter()
        interpreter.invoke()
        inference_time = time.perf_counter() - start
        classes = classify.get_classes(interpreter, args.top_k, args.threshold)
        
        for c in classes:
            result = labels.get(c.id, c.id)
            result = result.replace(", ","/")
            print(f"{i} {img} {result}, {c.score:.5f}, {inference_time*1000:.1f}ms")
            f.write(f"{img}, {result}, {c.score:.5f}, {inference_time*1000:.1f}ms\n")
            i += 1

if __name__ == '__main__':
    main()